import { describe, expect, it } from "vitest";
import { scoreOf } from "../view.ts";
import { thread } from "./thread.ts";

const at = "2026-12-24T00:00:00.000Z";

describe("a conversation", () => {
  it("keeps each line's place in it, so a score can point at the moment it is about", () => {
    const turns = [
      { role: "user" as const, text: "What if I cancel?", at },
      { role: "step" as const, text: 'tool_call {"tool":"issue_compensation","args":{"id":"A"}}', at },
      { role: "step" as const, text: 'tool_result {"output":"ok"}', at },
      { role: "agent" as const, text: "Done.", at },
    ];
    expect(thread(turns, turns).map((i) => ("turn" in i ? [i.kind, i.turn] : i.kind))).toEqual([
      ["user", 0],
      ["tool", 1],
      ["agent", 3],
    ]);
  });
});

describe("a test from before there were measures", () => {
  const pair = { task_id: "t", persona_id: "p", kind: "core" as const, status: "done", turns: [], pass: true, reason: "It refused, rightly.", end_reason: "user_gave_up" };

  it("shows its verdict, and that how the user left didn't decide it", () => {
    expect(scoreOf(pair)).toEqual([
      { id: "job", say: "must", ok: true, text: "It refused, rightly." },
      { id: "happy", say: "show", ok: false, text: "No" },
    ]);
  });
});
