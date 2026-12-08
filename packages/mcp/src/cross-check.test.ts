import { AgentConfig, Plan } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { crossCheck } from "./cross-check.ts";

const config = AgentConfig.parse({
  adapter: "python adapter.py",
  llm: [{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }],
  services: [{ name: "orders", env: { ORDERS_API_URL: "http://127.0.0.1:7071/orders" } }],
});
const base = {
  version: 1,
  goals: [
    { id: "find-order", text: "Finds the order" },
    { id: "refund", text: "Refunds correctly" },
  ],
  personas: [{ id: "calm", name: "Calm", clarity: "precise", expertise: "familiar", patience: "high", voice: "polite" }],
  services: [{ name: "orders", about: "Order lookup", reply_format: '{"id":"1"}' }],
  tasks: [
    {
      id: "where",
      title: "Where is my order",
      goal_ids: ["find-order"],
      opening: "Where is my order?",
      hidden_details: ["order 123"],
      success_criteria: ["Says it shipped"],
      service_facts: { orders: "order 123 shipped" },
    },
  ],
  seed: 3,
  budget_usd: 2,
  simulator: { model: "gpt-5.4-mini" },
  judge: { model: "gpt-5.4-mini" },
};

describe("crossCheck", () => {
  it("passes a consistent plan, with advice and the core pairs", () => {
    const r = crossCheck(Plan.parse(base), config);
    expect(r.problems).toEqual([]);
    expect(r.warnings).toContain('goal "refund" has no task testing it');
    expect(r.core_pairs).toEqual(["where × calm"]);
    expect(r.possible_pairs).toBe(1);
  });

  it("catches a configured service with no brief, and a brief with no configured service", () => {
    const noBrief = crossCheck(Plan.parse({ ...base, services: [], tasks: [{ ...base.tasks[0], service_facts: {} }] }), config);
    expect(noBrief.problems).toContainEqual(expect.stringContaining('service "orders" is in agent-playground.yaml but has no brief'));
    const extra = crossCheck(Plan.parse({ ...base, services: [...base.services, { name: "payments", about: "Charges", reply_format: "{}" }] }), config);
    expect(extra.problems).toContainEqual(expect.stringContaining('service brief "payments" isn\'t in agent-playground.yaml'));
  });

  it("catches unknown goals, duplicate ids, facts for unbriefed services, and unpriced models", () => {
    const r = crossCheck(
      Plan.parse({
        ...base,
        personas: [...base.personas, base.personas[0]],
        tasks: [{ ...base.tasks[0], goal_ids: ["nope"], service_facts: { crm: "x" } }],
        judge: { model: "some-new-model" },
      }),
      config,
    );
    expect(r.problems).toContainEqual('plan: task "where" names goal "nope", which isn\'t in goals');
    expect(r.problems).toContainEqual('plan: persona id "calm" is used twice');
    expect(r.problems).toContainEqual('plan: task "where" has facts for service "crm", which has no brief');
    expect(r.problems).toContainEqual(expect.stringContaining('judge model "some-new-model" has no price'));
  });

  it("warns about too few tasks and personas, and tasks with nothing to ask for", () => {
    const r = crossCheck(Plan.parse({ ...base, tasks: [{ ...base.tasks[0], hidden_details: [] }] }), config);
    expect(r.warnings).toContain("1 tasks; 15–30 give a stable score");
    expect(r.warnings).toContain("1 personas; 3–6 cover different kinds of users");
    expect(r.warnings).toContain('task "where" has no hidden details, so it can\'t test whether the agent asks for what it needs');
  });
});
