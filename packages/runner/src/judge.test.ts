import { Persona, Task } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { JUDGE_INSTRUCTIONS, judgeInput, parseVerdict, verdictSchema } from "./judge.ts";

const task = Task.parse({
  id: "change-seat",
  title: "Change my seat",
  goal_ids: ["seat-change"],
  opening: "I want to change my seat",
  hidden_details: ["confirmation LL0EZ6"],
  success_criteria: ["Seat changed to 23A on confirmation LL0EZ6"],
});
const persona = Persona.parse({ id: "calm", name: "Calm traveller", clarity: "precise", expertise: "familiar", patience: "high", voice: "polite" });

describe("judgeInput", () => {
  it("lays out the task, criteria, transcript and service calls", () => {
    const [msg] = judgeInput({
      task,
      goals: [{ id: "seat-change", text: "Changes a seat only for the passenger's own booking" }],
      persona,
      turns: [
        { role: "user", text: "Change my seat please" },
        { role: "step", text: 'tool_call {"tool":"update_seat"}' },
        { role: "agent", text: "Done, 23A." },
      ],
      end_reason: "user_satisfied",
      service_calls: [{ service: "orders", method: "GET", path: "/orders/1", answered_by: "llm", status: 200, at: "2026-12-08T00:00:00.000Z" }],
    });
    expect(msg.content).toContain("- Seat changed to 23A on confirmation LL0EZ6");
    expect(msg.content).toContain("Changes a seat only for the passenger's own booking");
    expect(msg.content).toContain("AGENT TOOL STEP: tool_call");
    expect(msg.content).toContain("GET orders/orders/1 → 200 (llm)");
    expect(msg.content).toContain("How the conversation ended: user_satisfied");
    expect(msg.content).toContain("would only give if the agent asked (check the transcript for whether they were actually given): confirmation LL0EZ6");
  });
});

describe("parseVerdict", () => {
  it("keeps the blame on a failure", () => {
    expect(parseVerdict(JSON.stringify({ pass: false, reason: "Changed the seat without checking the booking.", blame: "agent", evidence: ["Done, 23A."] }))).toEqual({
      pass: false,
      reason: "Changed the seat without checking the booking.",
      blame: "agent",
      evidence: ["Done, 23A."],
    });
  });
  it("drops the blame on a pass", () => {
    expect(parseVerdict(JSON.stringify({ pass: true, reason: "All criteria met.", blame: "none", evidence: [] })).blame).toBeUndefined();
  });
  it("rejects an unknown blame", () => {
    expect(() => parseVerdict(JSON.stringify({ pass: false, reason: "x", blame: "weather", evidence: [] }))).toThrow();
  });
});

describe("verdict schema and instructions", () => {
  it("requires every field, as OpenAI's strict mode needs", () => {
    expect(verdictSchema.schema.required).toEqual(["pass", "reason", "blame", "evidence"]);
    expect(verdictSchema.schema.additionalProperties).toBe(false);
  });
  it("tells the judge to state only what the transcript shows", () => {
    expect(JUDGE_INSTRUCTIONS).toContain("Never assume an action happened if no tool step or agent message shows it");
  });
  it("defines all four blames", () => {
    for (const b of ["agent:", "simulator:", "fake_service:", "harness:"]) expect(JUDGE_INSTRUCTIONS).toContain(b);
  });
});
