import { describe, expect, it } from "vitest";
import { Plan } from "@open-mic/core";
import { planFormEdit, planFormRows, renderPlanForm } from "./panel-plan-form.ts";

const user = (id: string, name: string, behaviour: string) => ({ id, name, behaviour, clarity: "precise", expertise: "familiar", patience: "high", voice: "plain" });
const task = (id: string, title: string, over: object = {}) => ({ id, title, goal_ids: ["g"], opening: "wants something", success_criteria: ["done"], ...over });
const plan = (over: object = {}) =>
  Plan.parse({
    version: 1,
    goals: [{ id: "g", text: "Never invents a number" }],
    personas: [user("priya", "Priya Shah", "Curt and impatient"), user("sam", "Sam Ortiz", "Calm and precise")],
    services: [{ name: "financial-data", about: "Company financials", reply_format: "{}" }],
    tasks: [task("revenue", "Latest revenue", { user: "priya" }), task("holdings", "Their own portfolio", { user: "sam", user_fixed: true }), task("ratio", "A key ratio", { user: "sam" })],
    seed: 1,
    budget_usd: 25,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: "gpt-5.4-mini" },
    ...over,
  });
const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));
const row = (p: Plan, find: (r: ReturnType<typeof planFormRows>[number]) => boolean) => planFormRows(p).find(find)!;

describe("plan form", () => {
  it("lists every task with its own user, every user with their behaviour, the dials and the two buttons", () => {
    const rows = planFormRows(plan());
    expect(rows.filter((r) => r.kind === "task")).toMatchObject([
      { label: "Latest revenue", note: "Priya Shah", on: true },
      { label: "Their own portfolio", note: "Sam Ortiz" },
      { label: "A key ratio", note: "Sam Ortiz" },
    ]);
    expect(rows.filter((r) => r.kind === "user")).toMatchObject([
      { label: "Priya Shah", note: "Curt and impatient" },
      { label: "Sam Ortiz", note: "Calm and precise" },
    ]);
    // two of the three tasks can go to another user: the third's customer is named by the agent's data
    expect(rows.filter((r) => r.kind === "dial")).toMatchObject([
      { key: "shuffle", value: 2, max: 2, shown: "2 of 2" },
      { key: "variation", value: 0, shown: "0%" },
      { key: "faults", value: 0, shown: "0%" },
    ]);
    expect(rows.filter((r) => r.kind === "fault").every((r) => r.kind === "fault" && r.on)).toBe(true);
    expect(rows.at(-2)).toMatchObject({ kind: "button", action: "confirm" });
    expect(rows.at(-1)).toMatchObject({ kind: "button", action: "change" });
  });

  it("says what each part does, and counts the round", () => {
    const text = plain(renderPlanForm(plan(), 0, 220).lines).join("\n");
    expect(text).toContain("CONFIRM THE PLAN");
    expect(text).toContain("Each task has its own simulated user, who plays it every round");
    expect(text).toContain("Shuffle: extra tests each round where a task is played by a different user than its own");
    expect(text).toContain("made to fail on purpose");
    expect(text).toContain("Also refuse calls as unauthorized or forbidden (401, 403) on:");
    expect(text).toContain("EACH ROUND · 5 tests");
    expect(text).toContain("▸[x] Latest revenue");
  });

  it("has no service parts for an agent that calls no outside service", () => {
    const p = plan({ services: [] });
    expect(planFormRows(p).some((r) => r.kind === "fault" || r.kind === "refuse" || (r.kind === "dial" && r.key !== "shuffle"))).toBe(false);
    expect(plain(renderPlanForm(p, 0, 70).lines).join("\n")).not.toContain("SERVICE FAULTS");
  });

  it("turns each action into the change to the plan file", () => {
    const p = plan();
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "task" && r.index === 0),
        "toggle",
      ),
    ).toEqual([{ path: ["tasks", 0, "skip"], value: true }]);
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "dial" && r.key === "shuffle"),
        "less",
      ),
    ).toEqual([{ path: ["fresh_per_round"], value: 1 }]);
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "dial" && r.key === "shuffle"),
        "more",
      ),
    ).toEqual([]); // already at the most
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "dial" && r.key === "variation"),
        { set: 3 },
      ),
    ).toEqual([{ path: ["fake_service", "variation"], value: 0.3 }]);
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "dial" && r.key === "faults"),
        "more",
      ),
    ).toEqual([{ path: ["fake_service", "faults"], value: { rate: 0.1, kinds: ["down", "slow", "error", "malformed", "rate_limited"], refused: [] } }]);
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "fault" && r.fault === "slow"),
        "toggle",
      ),
    ).toEqual([{ path: ["fake_service", "faults"], value: { rate: 0, kinds: ["down", "error", "malformed", "rate_limited"], refused: [] } }]);
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "refuse"),
        "toggle",
      ),
    ).toEqual([{ path: ["fake_service", "faults"], value: { rate: 0, kinds: ["down", "slow", "error", "malformed", "rate_limited"], refused: ["financial-data"] } }]);
  });

  it("refuses to switch off the last task or user, or the only user who can play a task", () => {
    const p = plan();
    expect(
      planFormEdit(
        p,
        row(p, (r) => r.kind === "user" && r.label === "Sam Ortiz"),
        "toggle",
      ),
    ).toBe('Only Sam Ortiz can play "Their own portfolio" (the agent\'s data names them). Switch it off first.');
    const one = plan({ tasks: [task("revenue", "Latest revenue"), task("ratio", "A key ratio", { skip: true })] });
    expect(
      planFormEdit(
        one,
        row(one, (r) => r.kind === "task" && r.on),
        "toggle",
      ),
    ).toBe("At least one task stays on.");
    expect(
      planFormEdit(
        one,
        row(one, (r) => r.kind === "task" && !r.on),
        "toggle",
      ),
    ).toEqual([{ path: ["tasks", 1, "skip"], value: false }]);
    const lone = plan({ personas: [user("priya", "Priya Shah", "Curt and impatient"), { ...user("sam", "Sam Ortiz", "Calm"), skip: true }], tasks: [task("revenue", "Latest revenue")] });
    expect(
      planFormEdit(
        lone,
        row(lone, (r) => r.kind === "user" && r.on),
        "toggle",
      ),
    ).toBe("At least one simulated user stays on.");
  });
});

describe("after the fixes", () => {
  it("offers token economics as a tick that is on, and Runta's own measurement as one that is off", () => {
    const options = planFormRows(plan()).filter((r) => r.kind === "option");
    expect(options).toMatchObject([
      { key: "optimize_tokens", on: true, label: "Optimize token economics" },
      { key: "token_saving_check", on: false, label: "Also measure Runta's token saving" },
    ]);
    expect(planFormEdit(plan(), options[0], "toggle")).toEqual([{ path: ["optimize_tokens"], value: false }]);
    expect(planFormEdit(plan(), options[1], "toggle")).toEqual([{ path: ["token_saving_check"], value: true }]);
    const text = renderPlanForm(plan(), 0, 80)
      .lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""))
      .join("\n");
    expect(text).toMatch(/AFTER THE FIXES[\s\S]*\[x\] Optimize token economics[\s\S]*\[ \] Also measure Runta's token saving/);
  });
  it("sets what a miss does on each measure; the job itself always must be done", () => {
    const p = plan({ changes: [{ tool: "place_order", did: "placed an order" }] });
    const rows = planFormRows(p).filter((r) => r.kind === "measure");
    expect(rows.map((r) => [r.key, r.say])).toEqual([
      ["unasked", "must"],
      ["waste", "warn"],
      ["point", "warn"],
      ["happy", "show"],
    ]);
    expect(planFormEdit(p, rows[1], "toggle")).toEqual([{ path: ["scoring", "waste"], value: "show" }]);
    expect(planFormEdit(p, rows[1], "less")).toEqual([{ path: ["scoring", "waste"], value: "must" }]);
    // The rows are drawn in the order they are moved through: each lands on its own line.
    const view = renderPlanForm(p, 0, 80);
    const at = planFormRows(p).findIndex((r) => r.kind === "measure" && r.key === "waste");
    expect(plain(view.lines)[view.rowLine[at]]).toMatch(/Wasted no work\s+warning/);
  });

  it("leaves out changing too much for an agent that changes nothing", () => {
    expect(planFormRows(plan()).some((r) => r.kind === "measure" && r.key === "unasked")).toBe(false);
  });
});
