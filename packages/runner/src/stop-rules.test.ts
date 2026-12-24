import type { PlaygroundState } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { refuseRound, roundCost, tokenSavingDue, whyStop } from "./stop-rules.ts";

const plan = { target_pass_rate: 0.9, budget_usd: 10, token_saving_check: true };
const at = "2026-12-08T06:00:00.000Z";
/** Rounds as [n, core, fresh, usd]. */
const state = (rounds: Array<[number, number | undefined, number | undefined, number?]>, spent = 1, extra: Partial<PlaygroundState> = {}): PlaygroundState => ({
  playground_id: "wrong-booking",
  status: "fixing",
  budget: { limit_usd: 10, spent_usd: spent, warned: false },
  rounds: rounds.map(([n, core, fresh, usd = 1]) => ({
    n,
    status: "done",
    started_at: at,
    pairs: [],
    usd,
    ...(core !== undefined && { core_pass_rate: core }),
    ...(fresh !== undefined && { fresh_pass_rate: fresh }),
  })),
  ...extra,
});

describe("whyStop", () => {
  it("keeps going below the target, with no fixed number of rounds", () => {
    const rising = state(
      [1, 2, 3, 4, 5, 6].map((n): [number, number, number] => [n, 0.1 * n, 0.1 * n]),
      6,
    );
    expect(whyStop(rising, plan)).toBeUndefined();
  });

  it("ends when the latest round's core and fresh pass rates both reach the target", () => {
    expect(
      whyStop(
        state([
          [1, 0.5, 0.4],
          [2, 0.95, 0.9],
        ]),
        plan,
      ),
    ).toMatchObject({ reason: "target_met", detail: "round 2 passed 95% of core pairs and 90% of fresh pairs, target 90%" });
    expect(whyStop(state([[2, 0.95, 0.6]]), plan)).toBeUndefined();
  });

  it("asks before a round that won't fit in the budget left, and when it's spent", () => {
    expect(whyStop(state([[1, 0.5, 0.5, 4]], 7), plan)).toEqual({ reason: "budget_low", detail: "$3.00 of the $10.00 budget is left, and a round costs about $4.00", round_usd: 4 });
    expect(whyStop(state([[1, 0.5, 0.5, 4]], 10), plan)?.reason).toBe("over_budget");
    expect(roundCost(state([]))).toBeUndefined();
  });

  it("asks after two rounds without a better core pass rate, and not again until two more after the user says go on", () => {
    const flat = state([
      [1, 0.4, 0.4],
      [2, 0.6, 0.5],
      [3, 0.6, 0.6],
      [4, 0.5, 0.5],
    ]);
    expect(whyStop(flat, plan)).toMatchObject({ reason: "no_progress", detail: "rounds 3 and 4 didn't raise the core pass rate (60%, 50%)" });
    expect(whyStop({ ...flat, keep_going_from: 4 }, plan)).toBeUndefined();
  });

  it("honours a cap only when the user set one", () => {
    const three = state([
      [1, 0.1, 0.1],
      [2, 0.2, 0.2],
      [3, 0.3, 0.3],
    ]);
    expect(whyStop(three, { ...plan, max_rounds: 3 })?.reason).toBe("max_rounds");
    expect(whyStop(three, plan)).toBeUndefined();
  });
});

describe("refuseRound", () => {
  it("refuses past the budget or the target, and after no progress unless the user said keep going", () => {
    expect(refuseRound(state([[1, 0.5, 0.5]]), plan, 2)).toBeUndefined();
    expect(refuseRound(state([[1, 0.5, 0.5, 4]], 7), plan, 2)).toMatch("raise budget_usd in the plan only if the user agrees");
    expect(refuseRound(state([[1, 0.95, 0.95]]), plan, 2)).toMatch("the target is met");
    const flat = state([
      [1, 0.6, 0.6],
      [2, 0.6, 0.6],
      [3, 0.5, 0.5],
    ]);
    expect(refuseRound(flat, plan, 4)).toMatch("keep_going: true");
    expect(refuseRound(flat, plan, 4, false, true)).toBeUndefined();
  });
});

describe("the token-saving check", () => {
  const done = (n: number, extra = {}) => ({ n, status: "done" as const, started_at: at, pairs: [], usd: 1, core_pass_rate: 1, fresh_pass_rate: 1, ...extra });
  const withRounds = (rounds: PlaygroundState["rounds"], spent = 1): PlaygroundState => ({ ...state([], spent), rounds });

  it("is due once the rounds are over with budget left, and only once", () => {
    expect(tokenSavingDue(state([[1, 0.5, 0.5]]), plan)).toBe(false);
    expect(tokenSavingDue(withRounds([done(1)]), plan)).toBe(true);
    expect(tokenSavingDue(withRounds([done(1)], 10), plan)).toBe(false);
    expect(tokenSavingDue(withRounds([done(1)]), { ...plan, token_saving_check: false })).toBe(false);
    // Optimizing token economics asks for the same last round, with or without Runta's own measurement.
    expect(tokenSavingDue(withRounds([done(1)]), { ...plan, token_saving_check: false, optimize_tokens: true })).toBe(true);
    // With no cost fix committed there is nothing to check, unless Runta's own saving is to be measured.
    const fixesOnly = { ...plan, token_saving_check: false, optimize_tokens: true };
    expect(refuseRound(withRounds([done(1)]), fixesOnly, 2, true)).toMatch(/nothing for the token round to check/);
    expect(refuseRound(withRounds([done(1, { token_commit: "abc1234" })]), fixesOnly, 2, true)).toBeUndefined();
    expect(refuseRound(withRounds([done(1)]), plan, 2, true)).toBeUndefined();
    expect(refuseRound(withRounds([done(1)]), { ...plan, token_saving_check: false, optimize_tokens: false }, 2, true)).toMatch(/both off/);
    expect(tokenSavingDue(withRounds([done(1), done(2, { token_saving: true })]), plan)).toBe(false);
  });

  it("doesn't count as a round for the stop rules", () => {
    const s = withRounds([done(1, { core_pass_rate: 0.5, fresh_pass_rate: 0.5 }), done(2, { token_saving: true })]);
    expect(whyStop(s, plan)).toBeUndefined();
  });
});
