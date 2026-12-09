// What the apl panel's Plan and Rounds tabs show, from the playground's rounds (SPEC §5.10). Pure.
import type { PlaygroundState } from "@agent-playground/core";
import type { RoundSummary } from "./panel-tabs.ts";

type Rounds = PlaygroundState["rounds"];
const real = (rounds: Rounds) => rounds.filter((r) => !r.token_saving);

/** Each task's core pair in the latest round that has results: what the Plan tab marks and a task's view shows. */
export function lastPairs(rounds: Rounds) {
  const latest = [...real(rounds)].reverse().find((r) => r.pairs.some((x) => x.pass !== undefined));
  return new Map((latest?.pairs ?? []).filter((x) => x.kind === "core" && x.pass !== undefined).map((x) => [x.task_id, x]));
}

/** Each round with its pass rates and every test in it. */
export const roundSummaries = (rounds: Rounds): RoundSummary[] =>
  real(rounds).map((r) => ({
    n: r.n,
    running: r.status === "running",
    core: r.core_pass_rate,
    fresh: r.fresh_pass_rate,
    pairs: r.pairs.map((x) => ({ task_id: x.task_id, persona_id: x.persona_id, kind: x.kind, status: x.status, pass: x.pass, reason: x.reason ?? x.error })),
  }));

/** Every test in the Rounds tab's order (newest round first), with its round: what the cursor moves over. */
export const pairList = (rounds: Rounds) => [...roundSummaries(rounds)].reverse().flatMap((r) => r.pairs.map((p) => ({ ...p, round: r.n })));
