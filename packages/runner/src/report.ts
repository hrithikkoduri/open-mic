// write_report's data (SPEC §5.8): scores per round, cost per task, what still fails, and the token-saving check.
// Claude Code writes the prose.
import { MEASURES, warnings, type PairSummary, type PlaygroundState, type Round } from "@open-mic/core";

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
  /** Every measure in the first and the latest round: how many tests did well on it, of those scored on it. */
  measures?: Array<{ measure: string; first_round: { n: number; ok: number; of: number }; last_round: { n: number; ok: number; of: number } }>;
  /** Tests that passed in the latest round with something to look at. */
  passed_with_a_warning?: Array<{ task_id: string; persona_id: string; warnings: string[] }>;
  /** The token-saving check, when it ran. */
  token_saving?: TokenSavingReport;
  /** The token round: the same core tests before and after the token fixes. */
  token_economics?: TokenEconomicsReport;
}

export interface TokenEconomicsReport {
  before_round: number;
  after_round: number;
  /** Core tests that ran in both rounds. */
  conversations: number;
  /** The agent's cost for one conversation, averaged over those tests. */
  usd_per_conversation: { before: number; after: number; change_pct: number };
  /** The agent's input tokens for one conversation (fresh, cached and written to cache). */
  input_tokens_per_conversation: { before: number; after: number; change_pct: number };
  pass_rate: { before: number; after: number };
  /** The commit that holds the token fixes, when there was one. */
  commit?: string;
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

/** The last test round against the token round, on the core tests both ran: what the token fixes changed. */
export function tokenEconomicsReport(regular: Round[], check: Round | undefined): TokenEconomicsReport | undefined {
  const before = regular.filter((r) => r.status === "done").at(-1);
  if (!before || !check || check.status !== "done") return undefined;
  const was = new Map(before.pairs.filter((p) => p.kind === "core" && p.status === "done").map((p) => [key(p), p]));
  const matched = check.pairs
    .filter((p) => p.status === "done" && was.has(key(p)) && p.agent_usd !== undefined && was.get(key(p))!.agent_usd !== undefined)
    .map((after) => ({ before: was.get(key(after))!, after }));
  if (!matched.length) return undefined;
  const side = (s: "before" | "after") => ({
    usd: avg(matched.map((m) => m[s].agent_usd ?? 0)),
    tokens: Math.round(avg(matched.map((m) => m[s].agent_input_tokens ?? 0))),
    pass: matched.filter((m) => m[s].pass).length / matched.length,
  });
  const [b, a] = [side("before"), side("after")];
  return {
    before_round: before.n,
    after_round: check.n,
    conversations: matched.length,
    usd_per_conversation: { before: b.usd, after: a.usd, change_pct: change(b.usd, a.usd) },
    input_tokens_per_conversation: { before: b.tokens, after: a.tokens, change_pct: change(b.tokens, a.tokens) },
    pass_rate: { before: b.pass, after: a.pass },
    ...(before.token_commit && { commit: before.token_commit }),
  };
}

function measured(rounds: Round[]): Pick<ReportData, "measures" | "passed_with_a_warning"> {
  const scored = rounds.filter((r) => r.pairs.some((p) => p.score));
  const [first, last] = [scored.at(0), scored.at(-1)];
  if (!first || !last) return {}; // from before there were measures
  const tally = (r: Round, id: keyof typeof MEASURES) => {
    const got = r.pairs.flatMap((p) => p.score?.filter((s) => s.id === id) ?? []);
    return { n: r.n, ok: got.filter((s) => s.ok).length, of: got.length };
  };
  const warned = last.pairs.filter((p) => p.pass && warnings(p.score).length);
  return {
    measures: (Object.keys(MEASURES) as Array<keyof typeof MEASURES>)
      .map((id) => ({ measure: MEASURES[id].name, first_round: tally(first, id), last_round: tally(last, id) }))
      .filter((m) => m.last_round.of),
    ...(warned.length && { passed_with_a_warning: warned.map((p) => ({ task_id: p.task_id, persona_id: p.persona_id, warnings: warnings(p.score).map((w) => `${MEASURES[w.id].name}: ${w.text}`) })) }),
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
  const tokenRound = all.filter((r) => r.token_saving).at(-1);
  const saving = tokenRound?.runta_saving ? tokenSavingReport(rounds, tokenRound) : undefined;
  const economics = tokenEconomicsReport(rounds, tokenRound);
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
    ...measured(rounds),
    ...(saving && { token_saving: saving }),
    ...(economics && { token_economics: economics }),
  };
}
