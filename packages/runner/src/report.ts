// write_report's data (SPEC §5.8): scores per round, cost per task, what still fails, and the token-saving check.
// Claude Code writes the prose.
import type { PairSummary, PlaygroundState, Round } from "@agent-playground/core";

export interface TokenSavingReport {
  /** The last regular round (token saving off) and the check round (on), on the same code. */
  off_round: number;
  on_round: number;
  /** The saving: the last round's own agent requests sent again, off vs on. Same requests, so the difference is token saving. */
  replay?: {
    calls: number;
    failed: number;
    input_tokens: { off: number; on: number; change_pct: number };
    /** At the model's uncached input rate. */
    input_usd: { off: number; on: number; change_pct: number };
    by_task: Array<{ task_id: string; calls: number; off_tokens: number; on_tokens: number; change_pct: number }>;
  };
  /** Whether the agent still passes with saving on: the core pairs that finished in both rounds. */
  pass_rate: { pairs: number; off: number; on: number };
}

export interface ReportData {
  playground: string;
  budget: { limit_usd: number; spent_usd: number };
  rounds: Array<{ n: number; status: string; commit?: string; pairs: number; passed: number; core_pass_rate?: number; fresh_pass_rate?: number; usd: number; token_saving?: true }>;
  /** Average agent cost per task, first round it ran vs last round it ran: the before/after for the PR. */
  agent_usd_per_task: Array<{ task_id: string; first_round: number; first_usd: number; last_round: number; last_usd: number }>;
  /** Pairs that failed in the latest round, with the judge's blame and reason. */
  still_failing: Array<{ task_id: string; persona_id: string; blame?: string; reason?: string }>;
  /** The token-saving check, when it ran. */
  token_saving?: TokenSavingReport;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const change = (off: number, on: number) => (off ? Math.round(((on - off) / off) * 1000) / 10 : 0);
const key = (p: PairSummary) => `${p.task_id}\u0000${p.persona_id}`;

export function tokenSavingReport(regular: Round[], check: Round | undefined): TokenSavingReport | undefined {
  const off = regular.filter((r) => r.status === "done").at(-1);
  if (!off || !check || check.status !== "done") return undefined;
  const offPairs = new Map(off.pairs.filter((p) => p.kind === "core" && p.status === "done").map((p) => [key(p), p]));
  const matched = check.pairs.filter((p) => p.status === "done" && offPairs.has(key(p))).map((on) => ({ off: offPairs.get(key(on))!, on }));
  const passed = (side: "off" | "on") => (matched.length ? matched.filter((m) => m[side].pass).length / matched.length : 0);
  const r = check.replay;
  return {
    off_round: off.n,
    on_round: check.n,
    ...(r && {
      replay: {
        calls: r.calls,
        failed: r.failed,
        input_tokens: { ...r.input_tokens, change_pct: change(r.input_tokens.off, r.input_tokens.on) },
        input_usd: { ...r.input_usd, change_pct: change(r.input_usd.off, r.input_usd.on) },
        by_task: r.by_task.map((t) => ({ ...t, change_pct: change(t.off_tokens, t.on_tokens) })),
      },
    }),
    pass_rate: { pairs: matched.length, off: passed("off"), on: passed("on") },
  };
}

export function reportData(state: PlaygroundState): ReportData {
  const all = [...state.rounds].sort((a, b) => a.n - b.n);
  const rounds = all.filter((r) => !r.token_saving);
  const perTask = new Map<string, Map<number, number[]>>();
  for (const r of rounds)
    for (const p of r.pairs)
      if (p.status === "done" && p.agent_usd !== undefined) {
        const byRound = perTask.get(p.task_id) ?? new Map<number, number[]>();
        byRound.set(r.n, [...(byRound.get(r.n) ?? []), p.agent_usd]);
        perTask.set(p.task_id, byRound);
      }
  const latest = rounds.at(-1);
  const saving = tokenSavingReport(rounds, all.filter((r) => r.token_saving).at(-1));
  return {
    playground: state.playground_id,
    budget: { limit_usd: state.budget.limit_usd, spent_usd: state.budget.spent_usd },
    rounds: all.map((r) => ({
      n: r.n,
      status: r.status,
      ...(r.commit && { commit: r.commit }),
      pairs: r.pairs.length,
      passed: r.pairs.filter((p) => p.pass).length,
      ...(r.core_pass_rate !== undefined && { core_pass_rate: r.core_pass_rate }),
      ...(r.fresh_pass_rate !== undefined && { fresh_pass_rate: r.fresh_pass_rate }),
      usd: r.usd,
      ...(r.token_saving && { token_saving: true as const }),
    })),
    agent_usd_per_task: [...perTask].map(([task_id, byRound]) => {
      const ns = [...byRound.keys()].sort((a, b) => a - b);
      return { task_id, first_round: ns[0], first_usd: avg(byRound.get(ns[0])!), last_round: ns.at(-1)!, last_usd: avg(byRound.get(ns.at(-1)!)!) };
    }),
    still_failing: (latest?.pairs ?? [])
      .filter((p) => p.status !== "done" || !p.pass)
      .map((p) => ({ task_id: p.task_id, persona_id: p.persona_id, ...(p.blame && { blame: p.blame }), reason: p.reason ?? p.error })),
    ...(saving && { token_saving: saving }),
  };
}
