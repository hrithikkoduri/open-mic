// Stop rules (SPEC §5.4): when the rounds end. The budget and max_rounds are hard limits start_round enforces;
// a met target tells Claude Code to write the report.
import type { Plan, PlaygroundState } from "@agent-playground/core";

export type StopReason = "target_met" | "max_rounds" | "over_budget";

export interface Stop {
  reason: StopReason;
  detail: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Why the rounds should stop now, or undefined to keep going. Looks at the latest finished round. */
export function whyStop(state: PlaygroundState, plan: Pick<Plan, "target_pass_rate" | "max_rounds" | "budget_usd">): Stop | undefined {
  if (state.status === "over_budget" || state.budget.spent_usd >= plan.budget_usd)
    return { reason: "over_budget", detail: `spent $${state.budget.spent_usd.toFixed(2)} of the $${plan.budget_usd.toFixed(2)} budget` };
  const last = [...state.rounds]
    .filter((r) => r.status === "done")
    .sort((a, b) => a.n - b.n)
    .at(-1);
  if (last?.core_pass_rate !== undefined && last.core_pass_rate >= plan.target_pass_rate && (last.fresh_pass_rate ?? 1) >= plan.target_pass_rate)
    return {
      reason: "target_met",
      detail: `round ${last.n} passed ${pct(last.core_pass_rate)} of core pairs${last.fresh_pass_rate === undefined ? "" : ` and ${pct(last.fresh_pass_rate)} of fresh pairs`}, target ${pct(plan.target_pass_rate)}`,
    };
  const ran = Math.max(0, ...state.rounds.map((r) => r.n));
  if (ran >= plan.max_rounds && !state.rounds.some((r) => r.status === "running")) return { reason: "max_rounds", detail: `${ran} of ${plan.max_rounds} rounds ran` };
  return undefined;
}

/** Why round n may not start, or undefined when it may. */
export function refuseRound(state: PlaygroundState, plan: Pick<Plan, "max_rounds" | "budget_usd">, n: number): string | undefined {
  if (n > plan.max_rounds) return `round ${n} is past the plan's max_rounds (${plan.max_rounds}); raise max_rounds in the plan only if the user agrees`;
  if (state.budget.spent_usd >= plan.budget_usd)
    return `the budget is spent ($${state.budget.spent_usd.toFixed(2)} of $${plan.budget_usd.toFixed(2)}); raise budget_usd in the plan only if the user agrees`;
  return undefined;
}
