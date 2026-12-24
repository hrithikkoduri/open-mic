// Where a playground's rounds are kept (SPEC §5.4, §5.6, §5.9): .open-mic/<name>/state/ in the agent's repo.
//   state.json                         the playground: budget, rounds, pair summaries (the progress page reads it)
//   round-<n>/<task>__<persona>.json   one pair's full run: transcript, verdict, costs, the agent's logs
//   round-<n>/<task>__<persona>.live.json   the conversation so far, while the pair runs (the progress page)
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PlaygroundState, stateDir, type PairSummary, type Plan, type PlaygroundRef } from "@open-mic/core";
import type { PairRun } from "./run-pair.ts";

export const statePath = (pg: PlaygroundRef) => join(stateDir(pg), "state.json");
export const pairPath = (pg: PlaygroundRef, round: number, taskId: string, personaId: string) => join(stateDir(pg), `round-${round}`, `${taskId}__${personaId}.json`);
export const livePath = (pg: PlaygroundRef, round: number, taskId: string, personaId: string) => join(stateDir(pg), `round-${round}`, `${taskId}__${personaId}.live.json`);

function writeAtomic(path: string, data: unknown) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(data, null, 2) + "\n");
  renameSync(`${path}.tmp`, path);
}

export function readState(pg: PlaygroundRef, plan: Pick<Plan, "budget_usd">): PlaygroundState {
  if (existsSync(statePath(pg))) {
    const state = PlaygroundState.parse(JSON.parse(readFileSync(statePath(pg), "utf8")));
    state.budget.limit_usd = plan.budget_usd; // the plan is the source of truth for the budget
    return state;
  }
  return { playground_id: pg.name, status: "ready", budget: { limit_usd: plan.budget_usd, spent_usd: 0, warned: false }, rounds: [] };
}

export const writeState = (pg: PlaygroundRef, state: PlaygroundState) => writeAtomic(statePath(pg), state);
export function writePairRun(pg: PlaygroundRef, round: number, run: PairRun) {
  writeAtomic(pairPath(pg, round, run.pair.task_id, run.pair.persona_id), run);
  rmSync(livePath(pg, round, run.pair.task_id, run.pair.persona_id), { force: true });
}

export const writeLiveTurns = (pg: PlaygroundRef, round: number, taskId: string, personaId: string, turns: PairRun["turns"]) => writeAtomic(livePath(pg, round, taskId, personaId), { turns });

export function readPairRun(pg: PlaygroundRef, round: number, taskId: string, personaId: string): PairRun {
  const path = pairPath(pg, round, taskId, personaId);
  if (!existsSync(path)) throw new Error(`no result for ${taskId} × ${personaId} in round ${round}`);
  return JSON.parse(readFileSync(path, "utf8")) as PairRun;
}

export function totalUsd(run: PairRun): number {
  const c = run.costs;
  return c.agent.usd + c.simulated_user.usd + c.judge.usd + c.fake_service.usd;
}

export function summarize(run: PairRun): PairSummary {
  return {
    task_id: run.pair.task_id,
    persona_id: run.pair.persona_id,
    kind: run.pair.kind,
    status: "done",
    end_reason: run.end_reason,
    pass: run.verdict.pass,
    ...(run.verdict.blame && { blame: run.verdict.blame }),
    reason: run.verdict.reason,
    ...(run.verdict.score && { score: run.verdict.score }),
    usd: totalUsd(run),
    agent_usd: run.costs.agent.usd,
    agent_input_tokens: run.costs.agent.input + run.costs.agent.cache_read + run.costs.agent.cache_write_5m + run.costs.agent.cache_write_1h,
  };
}

/** Share of finished pairs of a kind that passed; undefined when none finished. */
export function passRate(pairs: PairSummary[], kind: "core" | "fresh"): number | undefined {
  const done = pairs.filter((p) => p.kind === kind && p.status === "done");
  return done.length ? done.filter((p) => p.pass).length / done.length : undefined;
}

/**
 * Claude Code waits for a round with round_status. While it does, it leaves a mark here every few seconds, so the
 * runner knows at the end whether anyone is listening (wake.ts).
 */
export const waitingFile = (pg: PlaygroundRef) => join(stateDir(pg), "waiting");
export function markWaiting(pg: PlaygroundRef): void {
  mkdirSync(stateDir(pg), { recursive: true });
  writeFileSync(waitingFile(pg), String(Date.now()));
}
export function waitedRecently(pg: PlaygroundRef, withinMs = 20_000, now = Date.now()): boolean {
  try {
    return now - Number(readFileSync(waitingFile(pg), "utf8")) < withinMs;
  } catch {
    return false;
  }
}

/** Is a background runner process still alive? */
export function runnerAlive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
