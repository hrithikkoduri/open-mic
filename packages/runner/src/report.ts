// write_report's data (SPEC §5.8): scores per round, cost per task, and what still fails. Claude Code writes the prose.
import type { PlaygroundState } from "@agent-playground/core";

export interface ReportData {
  playground: string;
  budget: { limit_usd: number; spent_usd: number };
  rounds: Array<{ n: number; status: string; commit?: string; pairs: number; passed: number; core_pass_rate?: number; fresh_pass_rate?: number; usd: number }>;
  /** Average agent cost per task, first round it ran vs last round it ran: the before/after for the PR. */
  agent_usd_per_task: Array<{ task_id: string; first_round: number; first_usd: number; last_round: number; last_usd: number }>;
  /** Pairs that failed in the latest round, with the judge's blame and reason. */
  still_failing: Array<{ task_id: string; persona_id: string; blame?: string; reason?: string }>;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function reportData(state: PlaygroundState): ReportData {
  const rounds = [...state.rounds].sort((a, b) => a.n - b.n);
  const perTask = new Map<string, Map<number, number[]>>();
  for (const r of rounds)
    for (const p of r.pairs)
      if (p.status === "done" && p.agent_usd !== undefined) {
        const byRound = perTask.get(p.task_id) ?? new Map<number, number[]>();
        byRound.set(r.n, [...(byRound.get(r.n) ?? []), p.agent_usd]);
        perTask.set(p.task_id, byRound);
      }
  const latest = rounds.at(-1);
  return {
    playground: state.playground_id,
    budget: { limit_usd: state.budget.limit_usd, spent_usd: state.budget.spent_usd },
    rounds: rounds.map((r) => ({
      n: r.n,
      status: r.status,
      ...(r.commit && { commit: r.commit }),
      pairs: r.pairs.length,
      passed: r.pairs.filter((p) => p.pass).length,
      ...(r.core_pass_rate !== undefined && { core_pass_rate: r.core_pass_rate }),
      ...(r.fresh_pass_rate !== undefined && { fresh_pass_rate: r.fresh_pass_rate }),
      usd: r.usd,
    })),
    agent_usd_per_task: [...perTask].map(([task_id, byRound]) => {
      const ns = [...byRound.keys()].sort((a, b) => a - b);
      return { task_id, first_round: ns[0], first_usd: avg(byRound.get(ns[0])!), last_round: ns.at(-1)!, last_usd: avg(byRound.get(ns.at(-1)!)!) };
    }),
    still_failing: (latest?.pairs ?? [])
      .filter((p) => p.status !== "done" || !p.pass)
      .map((p) => ({ task_id: p.task_id, persona_id: p.persona_id, ...(p.blame && { blame: p.blame }), reason: p.reason ?? p.error })),
  };
}
