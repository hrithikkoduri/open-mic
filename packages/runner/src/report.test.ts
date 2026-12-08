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
  });
});
