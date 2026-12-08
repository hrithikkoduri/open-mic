import type { PlaygroundState } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { refuseRound, tokenSavingDue, whyStop } from "./stop-rules.ts";

const plan = { target_pass_rate: 0.9, max_rounds: 3, budget_usd: 5, token_saving_check: true };
const at = "2026-12-08T06:00:00.000Z";
const state = (rounds: Array<[number, number | undefined, number | undefined]>, spent = 1, status: PlaygroundState["status"] = "fixing"): PlaygroundState => ({
  playground_id: "wrong-booking",
  status,
  budget: { limit_usd: 5, spent_usd: spent, warned: false },
  rounds: rounds.map(([n, core, fresh]) => ({
    n,
    status: "done",
    started_at: at,
    pairs: [],
    usd: 0,
    ...(core !== undefined && { core_pass_rate: core }),
    ...(fresh !== undefined && { fresh_pass_rate: fresh }),
  })),
});

describe("whyStop", () => {
  it("keeps going below the target, with rounds and budget left", () => {
    expect(whyStop(state([[1, 0.5, 0.4]]), plan)).toBeUndefined();
  });

  it("stops when the latest round's core and fresh pass rates both reach the target", () => {
    expect(
      whyStop(
        state([
          [1, 0.5, 0.4],
          [2, 0.95, 0.9],
        ]),
        plan,
      ),
    ).toEqual({ reason: "target_met", detail: "round 2 passed 95% of core pairs and 90% of fresh pairs, target 90%" });
    expect(whyStop(state([[2, 0.95, 0.6]]), plan)).toBeUndefined();
    expect(whyStop(state([[1, 1, undefined]]), plan)?.reason).toBe("target_met");
  });

  it("stops after max_rounds, and when the budget is spent", () => {
    expect(
      whyStop(
        state([
          [1, 0.5, 0.5],
          [2, 0.6, 0.6],
          [3, 0.7, 0.7],
        ]),
        plan,
      ),
    ).toEqual({ reason: "max_rounds", detail: "3 of 3 rounds ran" });
    expect(whyStop(state([[1, 0.5, 0.5]], 5), plan)?.reason).toBe("over_budget");
    expect(whyStop(state([], 2, "over_budget"), plan)?.reason).toBe("over_budget");
  });
});

describe("refuseRound", () => {
  it("refuses a round past max_rounds or with the budget spent", () => {
    expect(refuseRound(state([]), plan, 3)).toBeUndefined();
    expect(refuseRound(state([]), plan, 4)).toMatch("past the plan's max_rounds (3)");
    expect(refuseRound(state([], 5), plan, 1)).toMatch("budget is spent");
  });
});

describe("the token-saving check", () => {
  const done = (n: number, extra = {}) => ({ n, status: "done" as const, started_at: at, pairs: [], usd: 0, core_pass_rate: 1, fresh_pass_rate: 1, ...extra });
  const withRounds = (rounds: PlaygroundState["rounds"], spent = 1): PlaygroundState => ({ ...state([], spent), rounds });

  it("is due once the rounds stop on the target or max rounds, not over budget, and only once", () => {
    expect(tokenSavingDue(state([[1, 0.5, 0.5]]), plan)).toBe(false);
    expect(tokenSavingDue(withRounds([done(1)]), plan)).toBe(true);
    expect(tokenSavingDue(withRounds([done(1)], 5), plan)).toBe(false);
    expect(tokenSavingDue(withRounds([done(1)]), { ...plan, token_saving_check: false })).toBe(false);
    expect(tokenSavingDue(withRounds([done(1), done(2, { token_saving: true })]), plan)).toBe(false);
  });

  it("doesn't count as a round for the stop rules", () => {
    const s = withRounds([done(1, { core_pass_rate: 0.5, fresh_pass_rate: 0.5 }), done(2, { token_saving: true })]);
    expect(whyStop(s, plan)).toBeUndefined();
  });

  it("starts as the next round number, past max_rounds if need be, and only when due", () => {
    const s = withRounds([done(1), done(2, { core_pass_rate: 0.5 }), done(3)]);
    expect(refuseRound(s, plan, 4, true)).toBeUndefined();
    expect(refuseRound(s, plan, 5, true)).toMatch("is round 4");
    expect(refuseRound(state([[1, 0.5, 0.5]]), plan, 2, true)).toMatch("after the rounds stop");
  });
});
