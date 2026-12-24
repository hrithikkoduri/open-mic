// What a run produces: transcripts, verdicts, rounds and the playground state the progress page reads.
import { z } from "zod";
import { MEASURE_IDS, SAYS } from "./measures.ts";

export const Pair = z.object({ task_id: z.string(), persona_id: z.string(), kind: z.enum(["core", "fresh"]) });

export const Turn = z.object({ role: z.enum(["user", "agent", "step"]), text: z.string(), at: z.iso.datetime() });

/** How a test did on one measure (measures.ts Scored). */
export const ScoredSchema = z.object({ id: z.enum(MEASURE_IDS), say: z.enum(SAYS), ok: z.boolean(), text: z.string(), at: z.number().int().min(0).optional() });

export const Verdict = z.object({
  pass: z.boolean(),
  reason: z.string(),
  /** Who caused a failure. Only "agent" failures are fixed in the agent's code. */
  blame: z.enum(["agent", "simulator", "fake_service", "harness"]).optional(),
  evidence: z.array(z.string()).default([]),
  /** Each success criterion and how it came out. untestable: the test itself made it impossible to judge. */
  checks: z.array(z.object({ rule: z.string(), status: z.enum(["met", "not_met", "untestable"]), why: z.string() })).optional(),
  /** Every measure the test was scored on; a miss on a "must" fails it. Absent in runs from before there were measures. */
  score: z.array(ScoredSchema).optional(),
  /** What was wrong with the test itself (the simulated user strayed, the simulated data was missing), when something was. */
  test_problem: z.string().optional(),
});

/** A pair's agent tokens in disjoint buckets (see usage.ts) and their cost. */
export const Usage = z.object({
  input: z.number().int().min(0),
  cache_read: z.number().int().min(0),
  cache_write_5m: z.number().int().min(0),
  cache_write_1h: z.number().int().min(0),
  output: z.number().int().min(0),
  usd: z.number().min(0),
});

/** One call the agent made to an outside service, and how the fake service answered it. */
export const ServiceCall = z.object({
  service: z.string(),
  method: z.string(),
  path: z.string(),
  /** "broken": our own fake service could not write a reply (answered 502). The test's doing, never the agent's. */
  answered_by: z.enum(["pinned", "recorded", "llm", "no_brief", "fault", "broken"]),
  /** The failure the test made on purpose for this call (the plan's fake_service.faults), when it did. */
  fault: z.string().optional(),
  status: z.number().int(),
  at: z.iso.datetime(),
  /** The request's body and the reply as sent, cut short: enough to see what the fake service said. */
  asked: z.string().optional(),
  answered: z.string().optional(),
});

/** One pair in a round, as the progress page and round_status show it; the full run is in its own file. */
export const PairSummary = z.object({
  task_id: z.string(),
  persona_id: z.string(),
  kind: z.enum(["core", "fresh"]),
  status: z.enum(["queued", "running", "done", "error", "skipped"]),
  end_reason: z.enum(["agent_done", "user_satisfied", "user_gave_up", "max_turns", "timeout", "error"]).optional(),
  pass: z.boolean().optional(),
  blame: z.enum(["agent", "simulator", "fake_service", "harness"]).optional(),
  reason: z.string().optional(),
  /** All costs of this pair: agent, simulated user, judge, fake service. */
  usd: z.number().min(0).optional(),
  agent_usd: z.number().min(0).optional(),
  /** The agent's input tokens in this pair (uncached, cached and cache writes), from our proxy: what token saving cuts. */
  agent_input_tokens: z.number().int().min(0).optional(),
  /** Every measure, as in the pair's verdict: what round_status and the report show of it. */
  score: z.array(ScoredSchema).optional(),
  /** Set when the pair couldn't run (e.g. the agent's service wouldn't come back). */
  error: z.string().optional(),
});

/** The token-saving check's measurement: the last round's agent requests sent again, saving off vs on. */
export const ReplaySummary = z.object({
  /** Requests that got counts both times. */
  calls: z.number().int().min(0),
  /** Requests that couldn't be replayed or counted (not saved, an error reply). */
  failed: z.number().int().min(0),
  input_tokens: z.object({ off: z.number().min(0), on: z.number().min(0) }),
  /** The same input tokens at the model's uncached input rate, so prompt caching can't skew the comparison. */
  input_usd: z.object({ off: z.number().min(0), on: z.number().min(0) }),
  /** What the replay itself cost (both passes), added to the budget. */
  usd: z.number().min(0),
  by_task: z.array(z.object({ task_id: z.string(), calls: z.number().int(), off_tokens: z.number(), on_tokens: z.number() })),
});
export type ReplaySummary = z.infer<typeof ReplaySummary>;

export const Round = z.object({
  n: z.number().int().positive(),
  status: z.enum(["running", "done", "stopped", "over_budget"]),
  started_at: z.iso.datetime(),
  ended_at: z.iso.datetime().optional(),
  /** The commit that ended this round (commit_round). */
  commit: z.string().optional(),
  pairs: z.array(PairSummary),
  core_pass_rate: z.number().min(0).max(1).optional(),
  fresh_pass_rate: z.number().min(0).max(1).optional(),
  usd: z.number().min(0).default(0),
  /** The token round: the core pairs once more, on the final code, after the token fixes (the name is from when it only measured Runta's saving). */
  token_saving: z.boolean().optional(),
  /** The token round also ran with Runta's own token saving on, after measuring it (the plan's token_saving_check). */
  runta_saving: z.boolean().optional(),
  /** The commit that holds the token fixes made after this round. */
  token_commit: z.string().optional(),
  /** The token-saving check's replay, once it ran. */
  replay: ReplaySummary.optional(),
  /**
   * The token-saving check is measuring: the agent's last requests are being sent again, with saving off, then on.
   * No test runs meanwhile, so without this the round looks as if it had stalled.
   */
  measuring: z.object({ pass: z.enum(["off", "on"]), requests: z.number().int().min(0) }).optional(),
});

export const PlaygroundState = z.object({
  playground_id: z.string(),
  agent_computer_id: z.string().optional(),
  primary_computer_id: z.string().optional(),
  progress_url: z.string().optional(),
  status: z.enum(["ready", "running", "fixing", "over_budget", "done"]),
  budget: z.object({ limit_usd: z.number().positive(), spent_usd: z.number().min(0), warned: z.boolean().default(false) }),
  rounds: z.array(Round),
  /** The background runner's process id while a round runs. */
  runner_pid: z.number().int().optional(),
  /** The last finished round when the user said to keep going after two rounds without progress (SPEC §5.4). */
  keep_going_from: z.number().int().optional(),
});

export type Pair = z.infer<typeof Pair>;
export type Turn = z.infer<typeof Turn>;
export type Verdict = z.infer<typeof Verdict>;
export type Usage = z.infer<typeof Usage>;
export type ServiceCall = z.infer<typeof ServiceCall>;
export type PairSummary = z.infer<typeof PairSummary>;
export type Round = z.infer<typeof Round>;
export type PlaygroundState = z.infer<typeof PlaygroundState>;
