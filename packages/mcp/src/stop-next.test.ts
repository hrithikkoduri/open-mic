import type { Plan, PlaygroundState } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { nextAfterStop } from "./stop-next.ts";

const plan = { target_pass_rate: 0.9, budget_usd: 10, token_saving_check: true } as Plan;
const state: PlaygroundState = {
  playground_id: "x",
  status: "fixing",
  budget: { limit_usd: 10, spent_usd: 8, warned: true },
  rounds: [{ n: 2, status: "done", started_at: "2026-12-08T06:00:00Z", pairs: [], usd: 3, core_pass_rate: 0.6, fresh_pass_rate: 0.5 }],
};

describe("what Claude Code does at a stop", () => {
  it("asks to add budget, with the amount, before a round that won't fit", () => {
    const next = nextAfterStop({ reason: "budget_low", detail: "$2.00 of the $10.00 budget is left, and a round costs about $3.00", round_usd: 3 }, state, plan);
    expect(next).toContain('AskUserQuestion with "Add $6 (about 2 more rounds)" and "Stop and write the report"');
    expect(next).toContain("raise budget_usd in the plan by that amount");
  });

  it("asks whether to keep going after no progress, and passes keep_going only on a yes", () => {
    const next = nextAfterStop({ reason: "no_progress", detail: "rounds 1 and 2 didn't raise the core pass rate (60%, 60%)", round_usd: 3 }, state, plan);
    expect(next).toContain('"Keep going (about $3 a round)"');
    expect(next).toContain("Keep going: start_round 3 with keep_going: true");
  });

  it("ends with the report when the target is met", () => {
    expect(nextAfterStop({ reason: "target_met", detail: "round 2 passed 95%" }, { ...state, budget: { ...state.budget, spent_usd: 10 } }, plan)).toMatch(/^The rounds are over/);
  });
});
