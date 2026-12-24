// Stop rules (SPEC §5.4): rounds go on until the target is met; there is no fixed number of rounds. Two things make
// Claude Code stop and ask the user instead of spending more: the budget left can't cover another round (it asks to
// raise it), and two rounds in a row brought no progress (it asks whether to keep going). The token-saving check (a
// round with token saving on, run after the stop) never counts toward them.
import type { Plan, PlaygroundState } from "@open-mic/core";

/**
 * target_met ends the rounds. The others are questions for the user: budget_low (the next round likely won't fit in
 * what's left), over_budget (spent), no_progress (two rounds without a better core pass rate), max_rounds (a cap the
 * user asked for).
 */
export type StopReason = "target_met" | "budget_low" | "over_budget" | "no_progress" | "max_rounds";

export interface Stop {
  reason: StopReason;
  detail: string;
  /** What another round likely costs: the average of the rounds so far. */
  round_usd?: number;
}

type Rules = Pick<Plan, "target_pass_rate" | "budget_usd"> & Partial<Pick<Plan, "max_rounds" | "token_saving_check" | "optimize_tokens">>;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const money = (x: number) => `$${x.toFixed(2)}`;
const testRounds = (state: PlaygroundState) =>
  state.rounds
    .filter((r) => !r.token_saving)
    .slice()
    .sort((a, b) => a.n - b.n);
const finished = (state: PlaygroundState) => testRounds(state).filter((r) => r.status === "done");

/** What one more round likely costs: the average of the finished rounds (undefined before the first). */
export function roundCost(state: PlaygroundState): number | undefined {
  const done = finished(state).filter((r) => r.usd > 0);
  return done.length ? done.reduce((a, r) => a + r.usd, 0) / done.length : undefined;
}

/**
 * Two rounds in a row with no better core pass rate than the best before them: the fixes aren't working, and more
 * rounds won't help without the user. Counts only rounds after `keepGoingFrom` (the last round the user said to go on from).
 */
function noProgress(state: PlaygroundState, keepGoingFrom = 0): boolean {
  const done = finished(state).filter((r) => r.core_pass_rate !== undefined);
  if (done.length < 3) return false;
  const [a, b] = done.slice(-2);
  if (a.n <= keepGoingFrom) return false;
  const best = Math.max(...done.slice(0, -2).map((r) => r.core_pass_rate!));
  return a.core_pass_rate! <= best && b.core_pass_rate! <= best;
}

/** Why the rounds should stop now (done, or a question for the user), or undefined to keep going. */
export function whyStop(state: PlaygroundState, plan: Rules, keepGoingFrom = state.keep_going_from): Stop | undefined {
  const spent = state.budget.spent_usd;
  const round_usd = roundCost(state);
  const last = finished(state).at(-1);
  if (last?.core_pass_rate !== undefined && last.core_pass_rate >= plan.target_pass_rate && (last.fresh_pass_rate ?? 1) >= plan.target_pass_rate)
    return {
      reason: "target_met",
      detail: `round ${last.n} passed ${pct(last.core_pass_rate)} of core pairs${last.fresh_pass_rate === undefined ? "" : ` and ${pct(last.fresh_pass_rate)} of fresh pairs`}, target ${pct(plan.target_pass_rate)}`,
      round_usd,
    };
  if (spent >= plan.budget_usd) return { reason: "over_budget", detail: `spent ${money(spent)} of the ${money(plan.budget_usd)} budget`, round_usd };
  if (round_usd !== undefined && plan.budget_usd - spent < round_usd)
    return { reason: "budget_low", detail: `${money(plan.budget_usd - spent)} of the ${money(plan.budget_usd)} budget is left, and a round costs about ${money(round_usd)}`, round_usd };
  if (noProgress(state, keepGoingFrom)) {
    const [a, b] = finished(state).slice(-2);
    return { reason: "no_progress", detail: `rounds ${a.n} and ${b.n} didn't raise the core pass rate (${pct(a.core_pass_rate!)}, ${pct(b.core_pass_rate!)})`, round_usd };
  }
  const ran = Math.max(0, ...testRounds(state).map((r) => r.n));
  if (plan.max_rounds && ran >= plan.max_rounds && !testRounds(state).some((r) => r.status === "running"))
    return { reason: "max_rounds", detail: `${ran} of the ${plan.max_rounds} rounds you asked for ran`, round_usd };
  return undefined;
}

/**
 * The token-saving check is due: the plan wants it, the rounds are over (the target met, the user's cap, or the user
 * chose to stop after no progress) with budget left, and it hasn't run.
 */
export function tokenSavingDue(state: PlaygroundState, plan: Rules): boolean {
  const stop = whyStop(state, plan);
  const over = stop?.reason === "target_met" || stop?.reason === "max_rounds" || stop?.reason === "no_progress";
  return Boolean(plan.optimize_tokens || plan.token_saving_check) && over && state.budget.spent_usd < plan.budget_usd && !state.rounds.some((r) => r.token_saving && r.status === "done");
}

/**
 * Why round n may not start, or undefined when it may. `keepGoing`: the user said to go on after two rounds without
 * progress (it doesn't lift the budget: only the user raising budget_usd does).
 */
export function refuseRound(state: PlaygroundState, plan: Rules, n: number, tokenSaving = false, keepGoing = false): string | undefined {
  const next = Math.max(0, ...state.rounds.map((r) => r.n)) + 1;
  if (tokenSaving) {
    if (!plan.optimize_tokens && !plan.token_saving_check) return "the plan has optimize_tokens and token_saving_check both off";
    if (!tokenSavingDue(state, plan)) return "the token round runs once, after the rounds are over, with budget left";
    if (n !== next) return `the token round is round ${next}`;
    // It checks the cost fixes: with none, it would only spend a round to learn nothing.
    if (!plan.token_saving_check && !finished(state).at(-1)?.token_commit) return "no cost fix has been committed since the last round, so there is nothing for the token round to check";
    return undefined;
  }
  const stop = whyStop(state, plan);
  if (!stop) return undefined;
  if (stop.reason === "target_met") return `the target is met (${stop.detail}); the rounds are over`;
  if (stop.reason === "no_progress" && keepGoing) return undefined;
  if (stop.reason === "no_progress") return `${stop.detail}. Ask the user whether to keep going; if they say yes, call start_round with keep_going: true`;
  if (stop.reason === "max_rounds") return `${stop.detail}; raise max_rounds in the plan only if the user agrees`;
  return `${stop.detail}; raise budget_usd in the plan only if the user agrees`;
}
