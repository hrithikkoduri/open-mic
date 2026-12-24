// try_pair (SPEC §5.1): one conversation on the agent computer with scripted user lines, then its tokens and
// cost from our counting proxy's log (SPEC §5.5), with Runta's usage events as a cross-check. The simulated
// user replaces the scripted lines in M4.
import { assignUsage, costUsd, totalTokens, UsageEvent, type FromAdapter, type NormalizedUsage, type PlaygroundRef, type ServiceCall, type Tokens } from "@open-mic/core";
import { PROXY_LOG, proxyLogToEvents } from "./counting-proxy.ts";
import { beforePair, type BeforePairNote } from "./before-pair.ts";
import { restoreForPair } from "./harness-link.ts";
import { agentComputerReady, readAgentConfig, readPlan, readPrices, type Account } from "./playground.ts";
import { processLogs } from "./process-logs.ts";
import type { RuntimeLike } from "./shell.ts";
import { HARNESS_PATH, HARNESS_SOCKET } from "./agent-computer.ts";
import type { Driver } from "./drivers.ts";
import { answeringServices, playersOf } from "./players.ts";

export interface TryPairOptions {
  task_id: string;
  lines: string[];
  timeout_s?: number;
  /** How long to wait for Runta's usage events, the cross-check (they arrive within ~10 s when recorded). */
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
  /** The agent's tokens and cost, from our counting proxy. */
  agent: TokenLine;
  /** The fake service's own LLM calls, from our counting proxy. */
  fake_service: TokenLine;
  /** Runta's own count of the agent's calls, when Runta recorded them (Runta gateway machine 153aafa5 records none). */
  runta_cross_check: { calls: number; tokens: Tokens; matches_ours: boolean } | { calls: 0; note: string };
  /** Calls that couldn't be priced or placed. */
  unplaced: Array<{ event_id: string; reason: string }>;
  /** What was healed or prepared before the conversation (a crashed service restarted, with its log). */
  before_pair: BeforePairNote[];
  /** The agent's own server/worker log lines from this conversation (e.g. a traceback), when there were any. */
  process_log?: string;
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

function priceLine(usages: NormalizedUsage[], prices: ReturnType<typeof readPrices>, unplaced: TryPairResult["unplaced"]): TokenLine {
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

export async function tryPair(acct: Account, pg: PlaygroundRef, { task_id, lines, timeout_s = 120, usage_wait_s = 30 }: TryPairOptions): Promise<TryPairResult> {
  let rt = await agentComputerReady(acct, pg);
  if (!rt) throw new Error(`no agent computer for playground ${pg.name}: run setup_agent_computer first`);

  let task: { id: string; prepare?: string } = { id: task_id };
  let players: Driver | undefined;
  try {
    const plan = readPlan(pg);
    task = plan.tasks.find((t) => t.id === task_id) ?? task;
    players = plan.services.length ? playersOf(pg, plan) : undefined;
  } catch {
    // try_pair works before a plan exists too.
  }
  const config = readAgentConfig(pg.repo);
  if (config.reset.mode === "checkpoint") rt = await restoreForPair(rt, (id, body) => acct.rest.patchRuntime(id, body));
  const before_pair = await beforePair(rt, config, task);
  const start = await clock(rt);
  const { conversation_id } = (await harness(rt, "start", { task_id })) as { conversation_id: string };
  const transcript: TranscriptTurn[] = [];
  let ended: TryPairResult["ended"] = "lines_used";
  for (const text of lines) {
    transcript.push({ role: "user", text });
    const computer = rt;
    const send = async () => (await harness(computer, "send", { conversation_id, text, timeout_s })) as { turn: { messages: FromAdapter[]; ended: string } };
    const { turn } = await (players ? answeringServices(computer, players, send) : send());
    transcript.push(...toTurns(turn.messages));
    if (turn.ended !== "turn_end") ended = turn.ended === "timeout" ? "timeout" : "exited";
    else if (turn.messages.at(-1)?.type === "done") ended = "agent_done";
    else if (turn.messages.at(-1)?.type === "error") ended = "error";
    if (ended !== "lines_used") break;
  }
  const stopped = (await harness(rt, "stop", { conversation_id })) as { stopped: { stderr_tail: string }; service_calls: Array<ServiceCall & { provider_request_id?: string }> };
  const end = await clock(rt);
  const process_log = await processLogs(rt, start, end);

  const fakeIds = new Set(stopped.service_calls.map((c) => c.provider_request_id).filter(Boolean));
  const isFake = (e: UsageEvent) => fakeIds.has(e.payload.provider_request_id ?? "");
  // Our count: the proxy's log lines from this conversation (same clock as start/end: the agent computer's).
  const counted = proxyLogToEvents((await rt.exec(["cat", PROXY_LOG])).stdoutText, rt.id).filter((e) => e.occurred_at_unix_millis >= start && e.occurred_at_unix_millis <= end);

  // Runta's count, waited for until it stops changing.
  let events: UsageEvent[] = [];
  for (let waited = 0, stable = 0; waited < usage_wait_s && stable < 2; waited += 5) {
    await new Promise((r) => setTimeout(r, 5000));
    // On the playground computer the Runta token doesn't reach /v2/events (its token rule covers only its agent
    // computer), so the cross-check is skipped there; our own count doesn't depend on it.
    const listed = await acct.rest.listEvents({ runtime_id: rt.id, kind: "llm_usage" }).catch(() => undefined);
    if (!listed) break;
    const next = listed.map((e) => UsageEvent.parse(e));
    const inWindow = next.filter((e) => (e.payload.timing?.started_at_unix_ms ?? e.occurred_at_unix_millis) >= start - 500 && e.occurred_at_unix_millis <= end + 15_000);
    stable = inWindow.length === events.length && inWindow.length > 0 ? stable + 1 : 0;
    events = inWindow;
  }

  const prices = readPrices(pg.repo);
  const unplaced: TryPairResult["unplaced"] = [];
  const everything = [{ key: "all", start_ms: 0, end_ms: Number.MAX_SAFE_INTEGER }];
  const fake = assignUsage(counted.filter(isFake), everything);
  const agent = assignUsage(
    counted.filter((e) => !isFake(e)),
    everything,
  );
  unplaced.push(...fake.unassigned, ...agent.unassigned);
  const agentLine = priceLine(agent.byPair.get("all") ?? [], prices, unplaced);
  const runta = assignUsage(
    events.filter((e) => !isFake(e)),
    everything,
  );
  const runtaUsages = runta.byPair.get("all") ?? [];
  const runtaTokens = totalTokens(runtaUsages);

  return {
    transcript,
    ended,
    service_calls: stopped.service_calls.map(({ provider_request_id: _, ...call }) => call),
    agent: agentLine,
    fake_service: priceLine(fake.byPair.get("all") ?? [], prices, unplaced),
    runta_cross_check: runtaUsages.length
      ? { calls: runtaUsages.length, tokens: runtaTokens, matches_ours: runtaUsages.length === agentLine.calls && JSON.stringify(runtaTokens) === JSON.stringify(agentLine.tokens) }
      : { calls: 0, note: `Runta recorded no usage for this conversation within ${usage_wait_s} s (Runta gateway machine 153aafa5 records none); our count above doesn't depend on it.` },
    unplaced,
    before_pair,
    ...(process_log && { process_log }),
    ...(stopped.stopped.stderr_tail && { stderr_tail: stopped.stopped.stderr_tail.slice(-1500) }),
  };
}
