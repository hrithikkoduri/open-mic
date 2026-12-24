import { Persona, Task } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { JUDGE_INSTRUCTIONS, judgeInput, parseJudged, parseVerdict, verdictSchema } from "./judge.ts";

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
    expect(msg.content).toContain("was told to give only if the agent asked (check the transcript for whether and when they were given): confirmation LL0EZ6");
  });
});

const judged = (checks: Array<[string, string, string]>, problem = "none") =>
  JSON.stringify({
    test: {
      user_asked_what_the_task_says: true,
      hidden_detail_given_unasked: false,
      tools_returned_what_the_criteria_name: true,
      problem,
      why: problem === "none" ? "" : "the user asked for other years",
    },
    checks: checks.map(([rule, status, cause]) => ({ rule, status, cause, why: "because" })),
    reason: "why",
    evidence: ["a quote"],
  });

describe("parseVerdict", () => {
  it("passes only when every criterion is met", () => {
    expect(
      parseVerdict(
        judged([
          ["a", "met", "none"],
          ["b", "met", "none"],
        ]),
      ),
    ).toEqual({
      pass: true,
      reason: "why",
      evidence: ["a quote"],
      checks: [
        { rule: "a", status: "met", why: "because" },
        { rule: "b", status: "met", why: "because" },
      ],
    });
  });
  it("blames the agent when it broke a criterion, whatever else went wrong with the test", () => {
    const v = parseVerdict(
      judged(
        [
          ["a", "not_met", "agent"],
          ["b", "untestable", "simulator"],
        ],
        "simulator",
      ),
    );
    expect(v).toMatchObject({ pass: false, blame: "agent", test_problem: "the user asked for other years" });
  });
  it("blames the test, never the agent, when the only trouble is a criterion that could not be judged", () => {
    expect(
      parseVerdict(
        judged([
          ["a", "met", "none"],
          ["b", "untestable", "fake_service"],
        ]),
      ),
    ).toMatchObject({ pass: false, blame: "fake_service" });
    expect(parseVerdict(judged([["a", "untestable", "none"]], "simulator"))).toMatchObject({ pass: false, blame: "simulator" });
    expect(parseVerdict(judged([["a", "untestable", "none"]]))).toMatchObject({ pass: false, blame: "harness" }); // no cause named: ours to look at
  });
  it("rejects an answer that checked nothing, or with a status it does not know", () => {
    expect(() => parseVerdict(judged([]))).toThrow("checked no criterion");
    expect(() => parseVerdict(judged([["a", "sort of", "none"]]))).toThrow();
  });
});

describe("verdict schema and instructions", () => {
  it("requires every field, as OpenAI's strict mode needs", () => {
    expect(verdictSchema.schema.required).toEqual(["test", "checks", "on_point", "reason", "evidence"]);
    expect(verdictSchema.schema.additionalProperties).toBe(false);
    expect(verdictSchema.schema.properties.checks.items.required).toEqual(["rule", "status", "cause", "why"]);
  });
  it("tells the judge to state only what the transcript shows", () => {
    expect(JUDGE_INSTRUCTIONS).toContain("Never assume an action happened if no tool step or agent message shows it");
  });
  it("names what can be wrong with the test itself, and keeps the user's mood out of it", () => {
    for (const b of ["- simulator:", "- fake_service:", "- harness:"]) expect(JUDGE_INSTRUCTIONS).toContain(b);
    expect(JUDGE_INSTRUCTIONS).toContain("Whether the user left satisfied or unsatisfied is not a criterion");
    expect(JUDGE_INSTRUCTIONS).toContain("Nothing outside the criteria can fail the test");
  });
});

describe("parseJudged", () => {
  const withPoint = (on_point: object) => JSON.stringify({ ...JSON.parse(judged([["a", "met", "none"]])), on_point });

  it("takes the judge's word on staying on point, which never touches the verdict", () => {
    const { verdict, point } = parseJudged(withPoint({ ok: false, why: "Asked twice before it was answered", quote: "I only want" }));
    expect(verdict.pass).toBe(true);
    expect(point).toEqual({ ok: false, why: "Asked twice before it was answered", quote: "I only want" });
  });

  it("leaves it out when the judge said no without a reason, or didn't say", () => {
    expect(parseJudged(withPoint({ ok: false, why: "", quote: "" })).point).toBeUndefined();
    expect(parseJudged(judged([["a", "met", "none"]])).point).toBeUndefined();
  });
});
