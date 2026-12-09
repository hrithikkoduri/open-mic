import { describe, expect, it } from "vitest";
import type { Round } from "@open-mic/core";
import { reportData, tokenEconomicsReport } from "./report.ts";

const at = "2026-12-08T06:00:00.000Z";
const pair = (task_id: string, pass: boolean, agent_usd: number, blame?: "agent" | "simulator") => ({
  task_id,
  persona_id: "p1",
  kind: "core" as const,
  status: "done" as const,
  pass,
  agent_usd,
  usd: agent_usd * 1.2,
  ...(blame && { blame, reason: `${task_id} failed` }),
});

describe("reportData", () => {
  it("summarises rounds, before/after agent cost per task, and what still fails", () => {
    const data = reportData({
      playground_id: "airline-agent",
      status: "fixing",
      budget: { limit_usd: 3, spent_usd: 0.4, warned: false },
      rounds: [
        { n: 1, status: "done", started_at: at, commit: "aaa111", pairs: [pair("seat", false, 0.02, "agent"), pair("cancel", true, 0.03)], core_pass_rate: 0.5, usd: 0.06 },
        { n: 2, status: "done", started_at: at, pairs: [pair("seat", true, 0.015), pair("cancel", false, 0.03, "simulator")], core_pass_rate: 0.5, usd: 0.054 },
      ],
    });
    expect(data.rounds).toEqual([
      { n: 1, status: "done", commit: "aaa111", pairs: 2, passed: 1, core_pass_rate: 0.5, usd: 0.06 },
      { n: 2, status: "done", pairs: 2, passed: 1, core_pass_rate: 0.5, usd: 0.054 },
    ]);
    expect(data.agent_usd_per_task.find((t) => t.task_id === "seat")).toEqual({ task_id: "seat", first_round: 1, first_usd: 0.02, last_round: 2, last_usd: 0.015 });
    expect(data.still_failing).toEqual([{ task_id: "cancel", persona_id: "p1", blame: "simulator", reason: "cancel failed" }]);
    expect(data.token_saving).toBeUndefined();
  });

  it("gives the saving from the replay and the pass rate from the core pairs in both rounds", () => {
    const core = (task_id: string, pass: boolean) => pair(task_id, pass, 0.02);
    const data = reportData({
      playground_id: "airline-agent",
      status: "fixing",
      budget: { limit_usd: 3, spent_usd: 1, warned: false },
      rounds: [
        { n: 1, status: "done", started_at: at, pairs: [core("seat", true), core("cancel", true), { ...pair("refund", true, 0.01), kind: "fresh" as const }], usd: 0.1 },
        {
          n: 2,
          status: "done",
          started_at: at,
          token_saving: true,
          runta_saving: true,
          pairs: [core("seat", true), core("cancel", false)],
          usd: 0.06,
          replay: {
            calls: 10,
            failed: 1,
            input_tokens: { off: 30_000, on: 24_000 },
            input_usd: { off: 0.012, on: 0.0096 },
            usd: 0.03,
            by_task: [
              { task_id: "seat", calls: 4, off_tokens: 10_000, on_tokens: 10_000 },
              { task_id: "cancel", calls: 6, off_tokens: 20_000, on_tokens: 14_000 },
            ],
          },
        },
      ],
    });
    expect(data.token_saving).toEqual({
      off_round: 1,
      on_round: 2,
      replay: {
        calls: 10,
        failed: 1,
        input_tokens: { off: 30_000, on: 24_000, change_pct: -20 },
        input_usd: { off: 0.012, on: 0.0096, change_pct: -20 },
        by_task: [
          { task_id: "seat", calls: 4, off_tokens: 10_000, on_tokens: 10_000, change_pct: 0 },
          { task_id: "cancel", calls: 6, off_tokens: 20_000, on_tokens: 14_000, change_pct: -30 },
        ],
      },
      pass_rate: { pairs: 2, off: 1, on: 0.5 },
    });
    expect(data.still_failing).toEqual([]); // the check round isn't "the latest round" for what still fails
    expect(data.rounds[1]).toMatchObject({ n: 2, token_saving: true });
  });
});

describe("what the token fixes changed", () => {
  const pair = (task_id: string, agent_usd: number, agent_input_tokens: number, pass = true, kind: "core" | "fresh" = "core") => ({
    task_id,
    persona_id: "p",
    kind,
    status: "done" as const,
    pass,
    agent_usd,
    agent_input_tokens,
  });
  const round = (n: number, pairs: ReturnType<typeof pair>[], over: Partial<Round> = {}) => ({ n, status: "done", started_at: "2026-12-09T10:00:00.000Z", usd: 1, pairs, ...over }) as Round;

  it("compares one conversation before and after, on the core tests both rounds ran", () => {
    const before = round(2, [pair("a", 0.08, 90_000), pair("b", 0.06, 70_000), pair("c", 0.2, 200_000, true, "fresh")], { token_commit: "abc1234" });
    const after = round(3, [pair("a", 0.05, 60_000), pair("b", 0.04, 60_000)], { token_saving: true });
    expect(tokenEconomicsReport([round(1, [pair("a", 0.09, 95_000)]), before], after)).toEqual({
      before_round: 2,
      after_round: 3,
      conversations: 2,
      usd_per_conversation: { before: 0.07, after: 0.045, change_pct: -35.7 },
      input_tokens_per_conversation: { before: 80_000, after: 60_000, change_pct: -25 },
      pass_rate: { before: 1, after: 1 },
      commit: "abc1234",
    });
  });

  it("says so when a token fix cost a test, and nothing until the token round is done", () => {
    const before = round(1, [pair("a", 0.08, 90_000), pair("b", 0.06, 70_000)]);
    expect(tokenEconomicsReport([before], round(2, [pair("a", 0.05, 60_000), pair("b", 0.04, 50_000, false)], { token_saving: true }))?.pass_rate).toEqual({ before: 1, after: 0.5 });
    expect(tokenEconomicsReport([before], undefined)).toBeUndefined();
    expect(tokenEconomicsReport([before], { ...round(2, []), status: "running", token_saving: true } as Round)).toBeUndefined();
  });
});
