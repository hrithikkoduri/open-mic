import { describe, expect, it } from "vitest";
import { reportData } from "./report.ts";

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

  it("compares the last round's core pairs with the token-saving check, pair by pair", () => {
    const core = (task_id: string, pass: boolean, tokens: number, usd: number) => ({ ...pair(task_id, pass, usd), agent_input_tokens: tokens });
    const data = reportData({
      playground_id: "airline-agent",
      status: "fixing",
      budget: { limit_usd: 3, spent_usd: 1, warned: false },
      rounds: [
        { n: 1, status: "done", started_at: at, pairs: [core("seat", true, 10_000, 0.02), core("cancel", true, 20_000, 0.04), { ...pair("refund", true, 0.01), kind: "fresh" as const }], usd: 0.1 },
        { n: 2, status: "done", started_at: at, token_saving: true, pairs: [core("seat", true, 8_000, 0.016), core("cancel", false, 16_000, 0.032)], usd: 0.06 },
      ],
    });
    expect(data.token_saving).toEqual({
      off_round: 1,
      on_round: 2,
      pairs: 2,
      agent_input_tokens: { off: 30_000, on: 24_000, change_pct: -20 },
      agent_usd: { off: 0.06, on: 0.048, change_pct: -20 },
      pass_rate: { off: 1, on: 0.5 },
      by_task: [
        { task_id: "seat", off_tokens: 10_000, on_tokens: 8_000, change_pct: -20 },
        { task_id: "cancel", off_tokens: 20_000, on_tokens: 16_000, change_pct: -20 },
      ],
    });
    expect(data.still_failing).toEqual([]); // the check round isn't "the latest round" for what still fails
    expect(data.rounds[1]).toMatchObject({ n: 2, token_saving: true });
  });
});
