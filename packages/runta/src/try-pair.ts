// try_pair (SPEC §5.1): one conversation on the agent computer with scripted user lines, then its tokens
// and cost from Runta's usage events. The simulated user replaces the scripted lines in M4.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assignUsage, costUsd, priceTable, totalTokens, UsageEvent, type FromAdapter, type NormalizedUsage, type ServiceCall, type Tokens } from "@agent-playground/core";
import { parse } from "yaml";
import { findAgentComputer, type Account } from "./playground.ts";
import type { RuntimeLike } from "./shell.ts";
import { HARNESS_PATH, HARNESS_SOCKET } from "./agent-computer.ts";

export interface TryPairOptions {
  task_id: string;
  lines: string[];
  timeout_s?: number;
  /** How long to wait for Runta's usage events (they arrive within ~10 s, M0 #5). */
  usage_wait_s?: number;
}

export interface TranscriptTurn {
  role: "user" | "agent" | "step";
  text: string;
}

export interface TokenLine {
  tokens: Tokens;
  usd: number;
  calls: number;
}

export interface TryPairResult {
  transcript: TranscriptTurn[];
  ended: "agent_done" | "lines_used" | "exited" | "timeout" | "error";
  service_calls: ServiceCall[];
  agent: TokenLine;
  fake_service: TokenLine;
  /** Usage events in the window that couldn't be priced or placed. */
  unplaced: Array<{ event_id: string; reason: string }>;
  /** Set when Runta recorded no usage events for this conversation: the token lines are then unknown, not zero (FRICTION #26). */
  usage_missing?: string;
  stderr_tail?: string;
}

async function harness(rt: RuntimeLike, op: string, body?: object): Promise<Record<string, unknown>> {
  const r = await rt.exec(["node", HARNESS_PATH, op, ...(body ? [JSON.stringify(body)] : []), "--socket", HARNESS_SOCKET], { timeoutSecs: 1900 });
  const reply = JSON.parse(r.stdoutText || "{}") as Record<string, unknown>;
  if (!reply.ok) throw new Error(`harness ${op}: ${String(reply.error ?? r.stderrText).slice(0, 500)}`);
  return reply;
}

const clock = async (rt: RuntimeLike) => Number((await rt.exec(["date", "+%s%3N"])).stdoutText.trim());

function toTurns(messages: FromAdapter[]): TranscriptTurn[] {
  return messages.flatMap((m): TranscriptTurn[] => {
    if (m.type === "agent") return [{ role: "agent", text: m.text }];
    if (m.type === "step") return [{ role: "step", text: `${m.name}${m.detail === undefined ? "" : ` ${JSON.stringify(m.detail)}`}` }];
    if (m.type === "error") return [{ role: "step", text: `error: ${m.message}` }];
    return [];
  });
}

function priceLine(usages: NormalizedUsage[], prices: ReturnType<typeof priceTable>, unplaced: TryPairResult["unplaced"]): TokenLine {
  let usd = 0;
  for (const u of usages) {
    try {
      usd += costUsd(prices, u);
    } catch (err) {
      unplaced.push({ event_id: u.event_id, reason: (err as Error).message });
    }
  }
  return { tokens: totalTokens(usages), usd, calls: usages.length };
}

export async function tryPair(acct: Account, repoDir: string, { task_id, lines, timeout_s = 120, usage_wait_s = 30 }: TryPairOptions): Promise<TryPairResult> {
  const rt = await findAgentComputer(acct, repoDir);
  if (!rt) throw new Error("no agent computer for this repo: run setup_agent_computer first");

  const start = await clock(rt);
  const { conversation_id } = (await harness(rt, "start", { task_id })) as { conversation_id: string };
  const transcript: TranscriptTurn[] = [];
  let ended: TryPairResult["ended"] = "lines_used";
  for (const text of lines) {
    transcript.push({ role: "user", text });
    const { turn } = (await harness(rt, "send", { conversation_id, text, timeout_s })) as { turn: { messages: FromAdapter[]; ended: string } };
    transcript.push(...toTurns(turn.messages));
    if (turn.ended !== "turn_end") ended = turn.ended === "timeout" ? "timeout" : "exited";
    else if (turn.messages.at(-1)?.type === "done") ended = "agent_done";
    else if (turn.messages.at(-1)?.type === "error") ended = "error";
    if (ended !== "lines_used") break;
  }
  const stopped = (await harness(rt, "stop", { conversation_id })) as { stopped: { stderr_tail: string }; service_calls: Array<ServiceCall & { provider_request_id?: string }> };
  const end = await clock(rt);

  // Runta's events, waited for until the count stops changing.
  const fakeIds = new Set(stopped.service_calls.map((c) => c.provider_request_id).filter(Boolean));
  let events: UsageEvent[] = [];
  for (let waited = 0, stable = 0; waited < usage_wait_s && stable < 2; waited += 5) {
    await new Promise((r) => setTimeout(r, 5000));
    const raw = (await acct.rest.api<{ data: { events: Array<{ kind: string }> } }>("GET", `/v2/events?runtime_id=${rt.id}&limit=200`)).data.events;
    const next = raw.filter((e) => e.kind === "llm_usage").map((e) => UsageEvent.parse(e));
    const inWindow = next.filter((e) => (e.payload.timing?.started_at_unix_ms ?? e.occurred_at_unix_millis) >= start - 500 && e.occurred_at_unix_millis <= end + 15_000);
    stable = inWindow.length === events.length && inWindow.length > 0 ? stable + 1 : 0;
    events = inWindow;
  }

  const pricesFile = join(repoDir, ".agent-playground", "prices.yaml");
  const prices = priceTable(existsSync(pricesFile) ? (parse(readFileSync(pricesFile, "utf8")) as Record<string, unknown>) : {});
  const unplaced: TryPairResult["unplaced"] = [];
  const fake = assignUsage(
    events.filter((e) => fakeIds.has(e.payload.provider_request_id ?? "")),
    [{ key: "fake", start_ms: 0, end_ms: Number.MAX_SAFE_INTEGER }],
  );
  const agent = assignUsage(
    events.filter((e) => !fakeIds.has(e.payload.provider_request_id ?? "")),
    [{ key: "pair", start_ms: start, end_ms: end }],
  );
  unplaced.push(...fake.unassigned, ...agent.unassigned);

  return {
    transcript,
    ended,
    service_calls: stopped.service_calls.map(({ provider_request_id: _, ...call }) => call),
    agent: priceLine(agent.byPair.get("pair") ?? [], prices, unplaced),
    fake_service: priceLine(fake.byPair.get("fake") ?? [], prices, unplaced),
    unplaced,
    ...(events.length === 0 &&
      transcript.some((t) => t.role === "agent") && {
        usage_missing: `Runta recorded no usage events for this conversation within ${usage_wait_s} s; token counts are unknown, not zero. Runta's event recording has gaps (FRICTION #26).`,
      }),
    ...(stopped.stopped.stderr_tail && { stderr_tail: stopped.stopped.stderr_tail.slice(-1500) }),
  };
}
