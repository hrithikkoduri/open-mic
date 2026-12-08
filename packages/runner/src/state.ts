// Where rounds are kept (SPEC §5.4, §5.6): .agent-playground/state/ in the agent's repo.
//   state.json                         the playground: budget, rounds, pair summaries (the progress page reads it)
//   round-<n>/<task>__<persona>.json   one pair's full run: transcript, verdict, costs, the agent's logs
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { PlaygroundState, type PairSummary, type Plan } from "@agent-playground/core";
import type { PairRun } from "./run-pair.ts";

export const stateDir = (repo: string) => join(repo, ".agent-playground", "state");
export const statePath = (repo: string) => join(stateDir(repo), "state.json");
export const pairPath = (repo: string, round: number, taskId: string, personaId: string) => join(stateDir(repo), `round-${round}`, `${taskId}__${personaId}.json`);

function writeAtomic(path: string, data: unknown) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(data, null, 2) + "\n");
  renameSync(`${path}.tmp`, path);
}

export function readState(repo: string, plan: Pick<Plan, "budget_usd">): PlaygroundState {
  if (existsSync(statePath(repo))) {
    const state = PlaygroundState.parse(JSON.parse(readFileSync(statePath(repo), "utf8")));
    state.budget.limit_usd = plan.budget_usd; // the plan is the source of truth for the budget
    return state;
  }
  return { playground_id: basename(resolve(repo)), status: "ready", budget: { limit_usd: plan.budget_usd, spent_usd: 0, warned: false }, rounds: [] };
}

export const writeState = (repo: string, state: PlaygroundState) => writeAtomic(statePath(repo), state);
export const writePairRun = (repo: string, round: number, run: PairRun) => writeAtomic(pairPath(repo, round, run.pair.task_id, run.pair.persona_id), run);

export function readPairRun(repo: string, round: number, taskId: string, personaId: string): PairRun {
  const path = pairPath(repo, round, taskId, personaId);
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
    usd: totalUsd(run),
    agent_usd: run.costs.agent.usd,
  };
}

/** Share of finished pairs of a kind that passed; undefined when none finished. */
export function passRate(pairs: PairSummary[], kind: "core" | "fresh"): number | undefined {
  const done = pairs.filter((p) => p.kind === kind && p.status === "done");
  return done.length ? done.filter((p) => p.pass).length / done.length : undefined;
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
