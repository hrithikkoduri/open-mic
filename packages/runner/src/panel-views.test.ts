import type { PlaygroundState } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { lastPairs, pairList } from "./panel-data.ts";
import { conversationDetail, taskDetail } from "./panel-views.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));
const plan = { goals: [{ id: "confirm-first", text: "Asks before any change" }], tasks: [], personas: [] };
const task = {
  id: "cancel-vague",
  title: "Cancel my flight, no details",
  goal_ids: ["confirm-first"],
  opening: "Taylor wants to cancel.",
  hidden_details: ["LL0EZ6"],
  success_criteria: ["Asks which booking"],
};

describe("panel views", () => {
  it("shows a task: what it tests, the customer, what they hold back, success, and the last result", () => {
    const lines = plain(taskDetail(task, plan, { pass: false, reason: "Cancelled PA441.", persona: "Priya" }, 46));
    expect(lines).toEqual(
      expect.arrayContaining([
        "  TESTS",
        "  1 Asks before any change",
        "  WON'T SAY UNLESS ASKED",
        "  • LL0EZ6",
        "  SUCCESS MEANS",
        "  • Asks which booking",
        "  ✗ failed · with Priya",
        "  Cancelled PA441.",
      ]),
    );
  });

  it("shows a conversation: the verdict and blame on top, then the user with how they behave, the agent, and tool steps on one line", () => {
    const data = {
      live: false,
      run: {
        verdict: { pass: false, reason: "It cancelled PA441 without asking.", blame: "agent" },
        turns: [
          { role: "user" as const, text: "Cancel my flight please" },
          { role: "step" as const, text: "tool_call cancel_flight" },
          { role: "agent" as const, text: "Done, PA441 is cancelled." },
        ],
      },
    };
    const lines = plain(conversationDetail(data, "Calm and precise", 46));
    expect(lines).toEqual(
      expect.arrayContaining([
        "  ✗ FAILED · blamed on the agent",
        "  It cancelled PA441 without asking.",
        "  User · calm and precise",
        "  Cancel my flight please",
        "  · tool_call cancel_flight",
        "  Agent",
        "  Done, PA441 is cancelled.",
      ]),
    );
    expect(plain(conversationDetail(undefined, "Priya", 46))).toContain("  Loading the conversation…");
  });

  it("lists every test newest round first, and each task's last core result", () => {
    const pair = (task_id: string, pass: boolean, reason?: string) => ({ task_id, persona_id: "p", kind: "core" as const, status: "done" as const, pass, reason });
    const rounds: PlaygroundState["rounds"] = [
      { n: 1, status: "done", started_at: "2026-12-08T10:00:00Z", usd: 0, pairs: [pair("a", false, "One. Two."), pair("b", true)] },
      { n: 2, status: "done", started_at: "2026-12-08T11:00:00Z", usd: 0, pairs: [pair("a", true), pair("b", false, "Three.")] },
    ];
    expect(pairList(rounds).map((f) => [f.round, f.task_id, f.pass])).toEqual([
      [2, "a", true],
      [2, "b", false],
      [1, "a", false],
      [1, "b", true],
    ]);
    expect([...lastPairs(rounds)].map(([id, x]) => [id, x.pass])).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });
});
