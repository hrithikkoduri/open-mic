import { AgentConfig, Plan } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { crossCheck } from "./cross-check.ts";

const config = AgentConfig.parse({
  adapter: "python adapter.py",
  llm: [{ name: "openai", kind: "openai", key_env: "OPENAI_API_KEY", models: [] }],
  env: {},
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
    expect(noBrief.problems).toContainEqual(expect.stringContaining('service "orders" is in open-mic.yaml but has no brief'));
    const extra = crossCheck(Plan.parse({ ...base, services: [...base.services, { name: "payments", about: "Charges", reply_format: "{}" }] }), config);
    expect(extra.problems).toContainEqual(expect.stringContaining('service brief "payments" isn\'t in open-mic.yaml'));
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
    expect(r.warnings).toContain("1 tasks; 8–12 (two or three per goal) keep a round to about ten minutes with a steady score");
    expect(r.warnings).toContain("1 personas; 3–5 cover different kinds of users");
    expect(r.warnings).toContain('task "where" has no hidden details and no follow-ups, so its test is one question and one answer: give the user something to be asked for, or something to ask next');
  });

  it("needs the plan's endpoint to exist and be usable, and prices for the agent's own models", () => {
    const withAgent = AgentConfig.parse({
      ...config,
      llm: [{ name: "parasail", kind: "openai-compatible", base_url: "https://api.parasail.io/v1", key_env: "LLM_API_KEY", models: ["parasail-deepseek-v4.1"] }],
    });
    const r = crossCheck(Plan.parse({ ...base, llm: "openrouter" }), withAgent);
    expect(r.problems).toContain('plan: the plan names the LLM endpoint "openrouter", which open-mic.yaml doesn\'t have');
    expect(r.problems).toContain('plan: agent (parasail) model "parasail-deepseek-v4.1" has no price; add it to .open-mic/prices.yaml with its source page');
  });
  it("needs every task to say which changes its user asks for, by names the plan lists", () => {
    const changes = [{ tool: "refund", did: "refunded an order" }];
    const [first] = base.tasks;
    expect(crossCheck(Plan.parse({ ...base, changes }), config).problems).toContain(
      `plan: task "${first.id}" doesn't say which changes its user asks for: add asks_for, with [] when they ask for none`,
    );
    expect(crossCheck(Plan.parse({ ...base, changes, tasks: [{ ...first, asks_for: ["reefund"] }] }), config).problems).toContain(
      `plan: task "${first.id}" asks_for "reefund", which isn't in the plan's changes`,
    );
    expect(crossCheck(Plan.parse({ ...base, changes, tasks: [{ ...first, asks_for: [] }] }), config).problems.filter((p) => p.includes("asks_for"))).toEqual([]);
  });
});
