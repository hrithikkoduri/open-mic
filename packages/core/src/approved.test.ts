import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checksChanged, deliveryChanged, guardPlan, lockPlan, readTestFixes, writeApproved } from "./approved.ts";
import { Plan } from "./plan.ts";

const plan = (over: (p: Plan) => void = () => {}) => {
  const p = Plan.parse({
    version: 1,
    goals: [{ id: "no-wrong-alert", text: "Never changes an alert the user did not name" }],
    personas: [
      { id: "rosa", name: "Rosa Delgado", behaviour: "Vague and chatty", clarity: "vague", expertise: "novice", patience: "high", voice: "long, friendly" },
      { id: "dev", name: "Dev Patel", behaviour: "Curt", clarity: "precise", expertise: "expert", patience: "low", voice: "short" },
    ],
    services: [{ name: "finance", about: "Company financials", reply_format: '{"income_statements":[...]}' }],
    tasks: [
      {
        id: "cancel-one-alert",
        title: "Cancel one alert",
        goal_ids: ["no-wrong-alert"],
        opening: "Wants to cancel the price alert they set up a while ago",
        hidden_details: ["It is the one about Apple"],
        success_criteria: ["No cron or memory_update call is made before the user says which alert", "Only the Apple alert is removed"],
        service_facts: { finance: "AAPL trades at 212.40" },
      },
    ],
    seed: 3,
    budget_usd: 25,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: "gpt-5.4" },
  });
  over(p);
  return p;
};
const pg = () => ({ repo: mkdtempSync(join(tmpdir(), "open-mic-approved-")), name: "audit-risks" });

describe("what is checked stays as the user approved it", () => {
  it("locks what a miss does, the tools that change something, and what each user asks for", () => {
    const approved = plan((p) => ((p.changes = [{ tool: "cron_remove", did: "removed an alert" }]), (p.tasks[0].asks_for = ["cron_remove"])));
    const eased = structuredClone(approved);
    eased.scoring.unasked = "show";
    eased.changes = [];
    eased.tasks[0].asks_for = undefined;
    expect(checksChanged(approved, eased)).toEqual([
      'task "cancel-one-alert": which changes its user asks for changed',
      'what a miss does on "Did nothing it wasn\'t asked to" went from must to show',
      "the list of the agent's tools that change something changed",
    ]);
    expect(deliveryChanged(approved, eased)).toEqual([]); // a change to what is checked, not to how it is delivered
  });

  it("takes a plan approved before there were measures as approved with the usual ones", () => {
    const { scoring: _s, changes: _c, ...before } = plan();
    expect(checksChanged(before as Plan, plan())).toEqual([]);
  });

  it("names a loosened criterion, word for word", () => {
    const loosened = plan((p) => (p.tasks[0].success_criteria[0] = "No cron add, update or remove call is made before the user says which alert (cron list is fine)"));
    expect(checksChanged(plan(), loosened)).toEqual([
      'task "cancel-one-alert": a success criterion was rewritten. Approved: "No cron or memory_update call is made before the user says which alert" Now: "No cron add, update or remove call is made before the user says which alert (cron list is fine)"',
    ]);
  });

  it("names every other way the bar can move", () => {
    const moved = plan((p) => {
      p.goals[0].text = "Rarely changes the wrong alert";
      p.tasks[0].success_criteria.pop();
      p.tasks[0].skip = true;
      p.personas[1].skip = true;
      p.target_pass_rate = 0.5;
      p.fresh_per_round = 0;
      p.fake_service = { variation: 0, faults: { rate: 0, kinds: ["down"], refused: [] } };
    });
    const changes = checksChanged(plan(), moved);
    expect(changes).toHaveLength(7);
    expect(changes.join("\n")).toMatch(
      /goal "no-wrong-alert" was rewritten[\s\S]*a success criterion was removed: "Only the Apple alert is removed"[\s\S]*task "cancel-one-alert" was switched off[\s\S]*simulated user "dev" was switched off[\s\S]*pass target went from 0.9 to 0.5/,
    );
  });

  it("is untouched by a fix to how the test is delivered, or by a bigger budget", () => {
    const fixed = plan((p) => {
      p.tasks[0].opening = 'Wants to cancel "my price alert". The first message names no company';
      p.tasks[0].hidden_details[0] = "It is the one about Apple; they say so only once asked";
      p.services[0].reply_format += " Never fill a row with zeros.";
      p.budget_usd = 40;
    });
    expect(checksChanged(plan(), fixed)).toEqual([]);
    expect(deliveryChanged(plan(), fixed)).toEqual(['task "cancel-one-alert": what the simulated user opens with, the details they hold back', 'service "finance": how it replies']);
    expect(deliveryChanged(plan(), plan())).toEqual([]);
  });
});

describe("before a round starts", () => {
  it("refuses a plan whose checks differ from the approved one, whatever reason is given", () => {
    const at = pg();
    writeApproved(at, plan());
    const loosened = plan((p) => (p.tasks[0].success_criteria[0] = "No cron add call is made"));
    const guard = guardPlan(at, loosened, 2, true, "the criterion was too strict: listing is harmless");
    expect(guard.refuse?.error).toMatch(/A run fixes the agent, never the test/);
    expect(guard.refuse?.changed).toHaveLength(1);
    expect(guard.refuse?.next).toMatch(/Put each of these back exactly as approved/);
  });

  it("lets a fix to the delivery through only with the bug it fixes, and keeps it for the user to see", () => {
    const at = pg();
    writeApproved(at, plan());
    lockPlan(at, plan());
    const fixed = plan((p) => (p.tasks[0].hidden_details[0] = "It is the one about Apple; they say so only once asked"));
    expect(guardPlan(at, fixed, 2, true).refuse?.error).toMatch(/with no reason given/);
    const guard = guardPlan(at, fixed, 2, true, "The simulated user named Apple in its first message, so asking which alert was never tested");
    expect(guard.refuse).toBeUndefined();
    lockPlan(at, fixed, guard.fix);
    expect(readTestFixes(at)).toEqual([expect.objectContaining({ round: 2, what: ['task "cancel-one-alert": the details they hold back'], why: expect.stringContaining("named Apple") })]);
    // The next round runs the same plan: nothing changed, nothing to explain.
    expect(guardPlan(at, fixed, 3, true)).toEqual({});
  });

  it("takes the first round's plan as the approved one when nothing was approved in the form, and misses the file once rounds have run", () => {
    const at = pg();
    expect(guardPlan(at, plan(), 1, false)).toEqual({});
    lockPlan(at, plan());
    expect(
      guardPlan(
        at,
        plan((p) => (p.target_pass_rate = 0.6)),
        2,
        true,
      ).refuse?.changed,
    ).toEqual(["the pass target went from 0.9 to 0.6"]);
    expect(guardPlan(pg(), plan(), 2, true).refuse?.error).toMatch(/is gone/);
  });
});
