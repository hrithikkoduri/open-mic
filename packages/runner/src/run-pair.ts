// One pair end to end (SPEC §5.4): the simulated user and the agent take turns on the agent computer until the
// simulated user ends it, the agent says it's done, the turn limit, or the time limit; then the judge grades it.
// Tokens come from our counting proxy's log, split by provider request id into agent / fake service /
// simulated user / judge, and priced.
import {
  assignUsage,
  costUsd,
  playerModels,
  scoreTest,
  toolCalls,
  totalTokens,
  withScore,
  type FromAdapter,
  type Pair,
  type Plan,
  type PriceTable,
  type ServiceCall,
  type Task,
  type Usage,
  type UsageEvent,
  type Verdict,
  type Work,
} from "@open-mic/core";
import { JUDGE_INSTRUCTIONS, judgeInput, parseJudged, verdictSchema, type JudgedTurn } from "./judge.ts";
import { parseSimulatedReply, simulatedUserInput, simulatedUserInstructions, type Line, SIMULATED_REPLY_SCHEMA } from "./simulated-user.ts";

type Tokens = NonNullable<ReplayedCall["usage"]>;

/** What run-pair needs from the agent computer; packages/runta implements it over Runta exec. */
export interface AgentComputerLink {
  /** Bring crashed services back (reported), then reset and prepare for this task; throws what can't be healed. */
  beforePair(task: Pick<Task, "id" | "prepare">): Promise<Array<{ what: string; service?: string; detail: string }>>;
  clock(): Promise<number>;
  start(taskId: string): Promise<string>;
  send(conversationId: string, text: string, timeoutS: number): Promise<{ messages: FromAdapter[]; ended: string }>;
  stop(conversationId: string): Promise<{ stderr_tail: string; service_calls: Array<ServiceCall & { provider_request_id?: string }> }>;
  llm(request: {
    model: string;
    instructions: string;
    input: Array<{ role: "user" | "assistant"; content: string }>;
    max_output_tokens?: number;
    schema?: { name: string; schema: Record<string, unknown> };
    /** Who is being played: for the record of the coding agent that plays them. */
    as?: { part: "user" | "judge"; who: string };
  }): Promise<{ text: string; provider_request_id?: string; usage?: Tokens }>;
  /** The agent's own process logs (its start: services) between two times, health checks removed. */
  processLogs(fromMs: number, toMs: number): Promise<string>;
  /** The counting proxy's calls between two times (agent computer clock), as usage events. */
  countedCalls(fromMs: number, toMs: number): Promise<UsageEvent[]>;
  /** sandbox: runta: deletes the Runta sandboxes the agent made since then, and says how long each lived. */
  sandboxesDone?(fromMs: number): Promise<Array<{ id: string; name?: string; seconds: number; deleted: boolean }>>;
}

/** One replayed request: the provider's counts for the same request sent again (harness replay.ts). */
export interface ReplayedCall {
  id: string;
  status: number;
  model?: string;
  api?: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
  note?: string;
}

export interface RunPairOptions {
  max_turns?: number;
  timeout_s?: number;
  turn_timeout_s?: number;
  /** What this task usually takes the agent, from earlier rounds: twice that is waste (core score.ts). */
  usual?: Work;
  /** Called with the conversation so far after each simulated-user line and each agent reply (the live view). */
  onTurns?: (turns: PairRun["turns"]) => void;
}

export type EndReason = "agent_done" | "user_satisfied" | "user_gave_up" | "max_turns" | "timeout" | "error";

export interface PairRun {
  pair: Pair;
  turns: Array<JudgedTurn & { at: string }>;
  started_at: string;
  ended_at: string;
  end_reason: EndReason;
  service_calls: ServiceCall[];
  verdict: Verdict;
  costs: { agent: Usage; fake_service: Usage; simulated_user: Usage; judge: Usage };
  stderr_tail?: string;
  /** What was healed or prepared before the pair (e.g. a crashed service restarted, with its log). */
  before_pair: Array<{ what: string; service?: string; detail: string }>;
  /** The agent's own server/worker log lines from this pair (e.g. a traceback), when there were any. */
  process_log?: string;
  /** Provider request ids of the agent's LLM calls in this pair: what the token-saving check replays. */
  agent_call_ids?: string[];
  /** The Runta sandboxes the agent made in this pair (sandbox: runta), deleted after it, each with how long it ran. */
  sandboxes?: Array<{ id: string; name?: string; seconds: number; deleted: boolean }>;
}

function toUsage(events: UsageEvent[], prices: PriceTable): Usage {
  const usages = assignUsage(events, [{ key: "all", start_ms: 0, end_ms: Number.MAX_SAFE_INTEGER }]).byPair.get("all") ?? [];
  const t = totalTokens(usages);
  const usd = usages.reduce((s, u) => s + costUsd(prices, u), 0);
  return { input: t.input, cache_read: t.cache_read, cache_write_5m: t.cache_write_5m, cache_write_1h: t.cache_write_1h, output: t.output, usd };
}

/** How much work a finished test took the agent. */
export const workOf = ({ turns, usd }: { turns: PairRun["turns"]; usd: number }): Work => ({
  calls: toolCalls(turns).length,
  seconds: turns.length > 1 ? (Date.parse(turns.at(-1)!.at) - Date.parse(turns[0].at)) / 1000 : 0,
  usd,
});

/** Adds tokens the user's coding agent used: counted, never priced. */
const withPlayed = (usage: Usage, tokens: Tokens[]): Usage =>
  tokens.reduce(
    (u, t) => ({
      ...u,
      input: u.input + t.input_tokens,
      output: u.output + t.output_tokens,
      cache_read: u.cache_read + t.cache_read_input_tokens,
      cache_write_5m: u.cache_write_5m + t.cache_creation_input_tokens,
    }),
    usage,
  );

export async function runPair(
  link: AgentComputerLink,
  plan: Plan,
  pair: Pair,
  prices: PriceTable,
  { max_turns = 12, timeout_s = 600, turn_timeout_s = 180, usual, onTurns }: RunPairOptions = {},
): Promise<PairRun> {
  const task = plan.tasks.find((t) => t.id === pair.task_id);
  const persona = plan.personas.find((p) => p.id === pair.persona_id);
  if (!task || !persona) throw new Error(`pair ${pair.task_id}:${pair.persona_id} is not in the plan`);

  const before_pair = await link.beforePair(task);
  const startMs = await link.clock();
  const started_at = new Date().toISOString();
  const deadline = Date.now() + timeout_s * 1000;
  const models = playerModels(plan);
  const simIds = new Set<string>();
  const judgeIds = new Set<string>();
  // Played by the user's coding agent, their tokens are its own count, and cost nothing here.
  const played = { simulated_user: [] as Tokens[], judge: [] as Tokens[] };
  const lines: Line[] = [];
  const turns: PairRun["turns"] = [];
  const add = (role: JudgedTurn["role"], text: string) => turns.push({ role, text, at: new Date().toISOString() });
  const instructions = simulatedUserInstructions(persona, task);
  const conversation = await link.start(task.id);

  let end_reason: EndReason = "max_turns";
  try {
    for (let turn = 0; turn < max_turns; turn++) {
      if (Date.now() > deadline) {
        end_reason = "timeout";
        break;
      }
      const sim = await link.llm({
        model: models.simulator,
        instructions,
        input: simulatedUserInput(lines),
        max_output_tokens: 500,
        schema: SIMULATED_REPLY_SCHEMA,
        as: { part: "user", who: persona.id },
      });
      if (sim.provider_request_id) simIds.add(sim.provider_request_id);
      else if (sim.usage) played.simulated_user.push(sim.usage);
      const { message, ending } = parseSimulatedReply(sim.text);
      if (message) {
        lines.push({ role: "user", text: message });
        add("user", message);
        onTurns?.(turns);
      }
      // No ending before the agent has said anything: a conversation the agent never joined tests nothing (seen live: a
      // first message with END: satisfied, judged a pass).
      if (ending && turn > 0) {
        end_reason = ending === "satisfied" ? "user_satisfied" : "user_gave_up";
        break;
      }
      const reply = await link.send(conversation, message, Math.max(1, Math.min(turn_timeout_s, (deadline - Date.now()) / 1000)));
      for (const m of reply.messages) {
        if (m.type === "agent") {
          lines.push({ role: "agent", text: m.text });
          add("agent", m.text);
        } else if (m.type === "step") add("step", `${m.name}${m.detail === undefined ? "" : ` ${JSON.stringify(m.detail)}`}`);
        else if (m.type === "error") add("step", `error: ${m.message}`);
      }
      onTurns?.(turns);
      if (reply.ended === "timeout") {
        end_reason = "timeout";
        break;
      }
      if (reply.ended !== "turn_end" || reply.messages.at(-1)?.type === "error") {
        end_reason = "error";
        break;
      }
      if (reply.messages.at(-1)?.type === "done") {
        end_reason = "agent_done";
        break;
      }
    }
  } catch (err) {
    await link.stop(conversation).catch(() => undefined); // don't leave the agent's process running for a test that broke
    throw err;
  }
  const stopped = await link.stop(conversation);
  const process_log = await link.processLogs(startMs, await link.clock());
  const sandboxes = (await link.sandboxesDone?.(startMs).catch(() => undefined)) ?? [];

  const caseForJudge = { task, goals: plan.goals, persona, turns, end_reason, service_calls: stopped.service_calls, stderr_tail: stopped.stderr_tail, process_log };
  let judgedTest: ReturnType<typeof parseJudged> | undefined;
  for (let attempt = 0; attempt < 2 && !judgedTest; attempt++) {
    const judged = await link.llm({
      model: models.judge,
      instructions: JUDGE_INSTRUCTIONS,
      input: judgeInput(caseForJudge),
      max_output_tokens: 3000,
      schema: verdictSchema,
      as: { part: "judge", who: persona.id },
    });
    if (judged.provider_request_id) judgeIds.add(judged.provider_request_id);
    else if (judged.usage) played.judge.push(judged.usage);
    try {
      judgedTest = parseJudged(judged.text);
    } catch {
      // A malformed verdict is retried once.
    }
  }
  const endMs = await link.clock();

  const fakeIds = new Set(stopped.service_calls.map((c) => c.provider_request_id).filter((id): id is string => Boolean(id)));
  const events = await link.countedCalls(startMs, endMs);
  const by = (ids: Set<string>) => events.filter((e) => ids.has(e.payload.provider_request_id ?? ""));
  const agentEvents = events.filter((e) => ![fakeIds, simIds, judgeIds].some((ids) => ids.has(e.payload.provider_request_id ?? "")));

  const agent = toUsage(agentEvents, prices);
  const ended_at = new Date().toISOString();
  // From the first line to the last: the judge's own time is not the agent's.
  const work = workOf({ turns, usd: agent.usd });
  const verdict: Verdict = judgedTest
    ? withScore(judgedTest.verdict, scoreTest({ plan, task, turns, end_reason, work, usual, verdict: judgedTest.verdict, point: judgedTest.point }))
    : { pass: false, reason: "The judge didn't return a readable verdict twice.", blame: "harness", evidence: [] };

  return {
    pair,
    before_pair,
    turns,
    started_at,
    ended_at,
    end_reason,
    service_calls: stopped.service_calls.map(({ provider_request_id: _, ...call }) => call),
    verdict,
    costs: {
      agent,
      fake_service: toUsage(by(fakeIds), prices),
      simulated_user: withPlayed(toUsage(by(simIds), prices), played.simulated_user),
      judge: withPlayed(toUsage(by(judgeIds), prices), played.judge),
    },
    ...(stopped.stderr_tail && { stderr_tail: stopped.stderr_tail.slice(-1500) }),
    ...(process_log && { process_log }),
    agent_call_ids: agentEvents.flatMap((e) => (e.payload.provider_request_id ? [e.payload.provider_request_id] : [])),
    ...(sandboxes.length && { sandboxes }),
  };
}
