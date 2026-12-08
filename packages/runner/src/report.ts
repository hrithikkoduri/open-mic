// write_report's data (SPEC §5.8): scores per round, cost per task, what still fails, and the token-saving check.
// Claude Code writes the prose.
import type { PairSummary, PlaygroundState, Round } from "@agent-playground/core";

export interface TokenSavingReport {
  /** The last regular round (token saving off) and the check round (on), on the same code. */
  off_round: number;
  on_round: number;
  /** Core pairs that finished in both rounds; the comparison uses only these. */
  pairs: number;
  agent_input_tokens: { off: number; on: number; change_pct: number };
  agent_usd: { off: number; on: number; change_pct: number };
  /** Share of those pairs that passed: token saving must not break the agent. */
  pass_rate: { off: number; on: number };
  by_task: Array<{ task_id: string; off_tokens: number; on_tokens: number; change_pct: number }>;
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
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const change = (off: number, on: number) => (off ? Math.round(((on - off) / off) * 1000) / 10 : 0);
const key = (p: PairSummary) => `${p.task_id}\u0000${p.persona_id}`;

export function tokenSavingReport(regular: Round[], check: Round | undefined): TokenSavingReport | undefined {
  const off = regular.filter((r) => r.status === "done").at(-1);
  if (!off || !check || check.status !== "done") return undefined;
  const usable = (p: PairSummary) => p.status === "done" && p.agent_input_tokens !== undefined;
  const offPairs = new Map(off.pairs.filter((p) => p.kind === "core" && usable(p)).map((p) => [key(p), p]));
  const matched = check.pairs.filter(usable).flatMap((on) => (offPairs.has(key(on)) ? [{ off: offPairs.get(key(on))!, on }] : []));
  const tokens = (side: "off" | "on") => sum(matched.map((m) => m[side].agent_input_tokens!));
  const usd = (side: "off" | "on") => sum(matched.map((m) => m[side].agent_usd ?? 0));
  const passed = (side: "off" | "on") => (matched.length ? matched.filter((m) => m[side].pass).length / matched.length : 0);
  const tasks = [...new Set(matched.map((m) => m.on.task_id))];
  return {
    off_round: off.n,
    on_round: check.n,
    pairs: matched.length,
    agent_input_tokens: { off: tokens("off"), on: tokens("on"), change_pct: change(tokens("off"), tokens("on")) },
    agent_usd: { off: usd("off"), on: usd("on"), change_pct: change(usd("off"), usd("on")) },
    pass_rate: { off: passed("off"), on: passed("on") },
    by_task: tasks.map((task_id) => {
      const mine = matched.filter((m) => m.on.task_id === task_id);
      const offT = sum(mine.map((m) => m.off.agent_input_tokens!));
      const onT = sum(mine.map((m) => m.on.agent_input_tokens!));
      return { task_id, off_tokens: offT, on_tokens: onT, change_pct: change(offT, onT) };
    }),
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
