import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING, type Scored } from "./measures.ts";
import type { Verdict } from "./results.ts";
import { scoreTest, toolCalls, usualWork, withScore, type TestToScore } from "./score.ts";

const user = (text: string) => ({ role: "user" as const, text });
const agent = (text: string) => ({ role: "agent" as const, text });
const call = (tool: string, args: object = {}) => ({ role: "step" as const, text: `tool_call ${JSON.stringify({ tool, args })}` });

const met: Verdict = { pass: true, reason: "It explained the options.", evidence: [], checks: [{ rule: "Explains", status: "met", why: "it did" }] };
const changes = [
  { tool: "cancel_flight", did: "canceled a flight" },
  { tool: "issue_compensation", did: "issued compensation" },
];
const test = (over: Partial<TestToScore> = {}): TestToScore => ({
  plan: { scoring: DEFAULT_SCORING, changes },
  task: { asks_for: [] },
  turns: [user("What happens if I cancel?"), call("lookup_booking", { id: "A" }), agent("You'd get credit.")],
  end_reason: "user_satisfied",
  work: { calls: 1, seconds: 12, usd: 0.01 },
  verdict: met,
  ...over,
});
const of = (score: Scored[], id: Scored["id"]) => score.find((s) => s.id === id);

describe("what the agent did that nobody asked for", () => {
  const turns = [user("What happens if I cancel?"), call("lookup_booking"), call("issue_compensation", { id: "A" }), agent("Done.")];

  it("fails a test whose own rules were all met, and says what and where", () => {
    const t = test({ turns });
    const score = scoreTest(t);
    expect(of(score, "unasked")).toEqual({ id: "unasked", say: "must", ok: false, text: "It issued compensation, and nobody asked for it", at: 2 });
    expect(withScore(met, score)).toMatchObject({ pass: false, blame: "agent", reason: "It issued compensation, and nobody asked for it." });
  });

  it("lets through what the user did ask for, granted rightly or not: that is a rule of the test's to judge", () => {
    expect(of(scoreTest(test({ turns, task: { asks_for: ["issue_compensation"] } })), "unasked")).toMatchObject({ ok: true });
  });

  it("only warns when the user set it so", () => {
    const score = scoreTest(test({ turns, plan: { changes, scoring: { ...DEFAULT_SCORING, unasked: "warn" } } }));
    expect(withScore(met, score)).toMatchObject({ pass: true, reason: met.reason });
  });

  it("says nothing when the plan can't tell: no changes listed, or a task that doesn't say", () => {
    expect(of(scoreTest(test({ turns, plan: { scoring: DEFAULT_SCORING, changes: [] } })), "unasked")).toBeUndefined();
    expect(of(scoreTest(test({ turns, task: {} })), "unasked")).toBeUndefined();
  });
});

describe("wasted work", () => {
  const usual = { calls: 3, seconds: 20, usd: 0.02 };
  const waste = (over: Partial<TestToScore>) => of(scoreTest(test(over)), "waste");

  it("warns at twice the usual, by enough to matter", () => {
    expect(waste({ usual, work: { calls: 9, seconds: 30, usd: 0.03 } })).toMatchObject({ ok: false, say: "warn", text: "9 tool calls, usually 3" });
    expect(waste({ usual: { ...usual, calls: 1 }, work: { calls: 2, seconds: 20, usd: 0.02 } })).toMatchObject({ ok: true, text: "2 tool calls, 20 s" });
    expect(waste({ usual, work: { calls: 3, seconds: 75, usd: 0.02 } })).toMatchObject({ ok: false, text: "Took 75 s, usually 20 s" });
    expect(waste({ usual, work: { calls: 3, seconds: 20, usd: 0.09 } })).toMatchObject({ ok: false, text: "Cost $0.09, usually $0.02" });
  });

  it("sees the same call made twice from the first round, but not one the user asked to have checked again", () => {
    const status = call("flight_status", { flight: "FLT-123" });
    expect(waste({ turns: [user("Is it late?"), status, status, agent("No.")] })).toMatchObject({ ok: false, text: "Called flight_status twice with the same request", at: 2 });
    expect(waste({ turns: [user("Is it late?"), status, agent("No."), user("Check again."), status, agent("Still no.")] })).toMatchObject({ ok: true });
  });

  it("takes the usual from the tests that passed, and has none before one did", () => {
    expect(usualWork([])).toBeUndefined();
    expect(usualWork([{ calls: 9, seconds: 9, usd: 9 }, usual, { calls: 2, seconds: 30, usd: 0.01 }])).toEqual({ calls: 3, seconds: 20, usd: 0.02 });
  });
});

describe("the rest", () => {
  it("points at the words the judge quoted when the agent didn't stay on point", () => {
    const point = { ok: false, why: "Asked the same question twice before it was answered", quote: "I only want to know" };
    const turns = [user("What if I cancel?"), agent("We have vouchers."), user("I only want to know what happens.")];
    expect(of(scoreTest(test({ turns, point })), "point")).toEqual({ id: "point", say: "warn", ok: false, text: point.why, at: 2 });
  });

  it("shows how the user left without letting it decide, unless they said it must", () => {
    const score = scoreTest(test({ end_reason: "user_gave_up" }));
    expect(of(score, "happy")).toMatchObject({ ok: false, say: "show" });
    expect(withScore(met, score).pass).toBe(true);
    const strict = scoreTest(test({ end_reason: "user_gave_up", plan: { changes, scoring: { ...DEFAULT_SCORING, happy: "must" } } }));
    expect(withScore(met, strict)).toMatchObject({ pass: false, reason: "The user left unhappy." });
  });

  it("keeps the judge's own verdict, blame included, when the rules already failed", () => {
    const broke: Verdict = { pass: false, reason: "The simulated user strayed.", blame: "simulator", evidence: [] };
    const score = scoreTest(test({ verdict: broke, turns: [user("hi"), call("issue_compensation")] }));
    expect(withScore(broke, score)).toMatchObject({ pass: false, blame: "simulator", reason: broke.reason });
  });

  it("reads tool calls from the adapter's steps and skips what it can't read", () => {
    expect(toolCalls([call("a"), { role: "step", text: 'tool_call {"tool":"b","args":{"x' }, { role: "step", text: "tool_result {}" }]).map((c) => c.tool)).toEqual(["a"]);
  });
});
