import { AgentConfig, Plan } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { citedFigures, crossCheck } from "./cross-check.ts";

const config = AgentConfig.parse({
  adapter: "python adapter.py",
  llm: [{ name: "openai", kind: "openai", key_env: "OPENAI_API_KEY", models: [] }],
  env: {},
  services: [{ name: "finance", env: { FINANCE_URL: "http://127.0.0.1:7071/finance" } }],
});
const plan = (task: object, judge = "gpt-5.4") =>
  Plan.parse({
    version: 1,
    goals: [{ id: "true-figures", text: "Never states a figure its tools did not return" }],
    personas: [{ id: "dev", name: "Dev Patel", behaviour: "Curt", clarity: "precise", expertise: "familiar", patience: "low", voice: "short", behaviours: ["pushes back once"] }],
    services: [{ name: "finance", about: "Company financials", reply_format: '{"income_statements":[...]}' }],
    tasks: [{ id: "margin", title: "Margin", goal_ids: ["true-figures"], opening: "Wants to know how much Tesla's margin moved", hidden_details: ["Means gross margin"], follow_ups: [], ...task }],
    seed: 3,
    budget_usd: 2,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: judge },
  });

describe("what a success criterion cites", () => {
  it("finds amounts, percentages and years, and leaves small whole numbers alone", () => {
    expect(citedFigures("The figures match the tool results (17.2% against 18.5%, down 1.3 points) for fiscal 2024")).toEqual(["17.2%", "18.5%", "1.3", "2024"]);
    expect(citedFigures("Revenue of $15.35B for 2024 and 14.33B for 2023; price 53.20")).toEqual(["15.35B", "2024", "14.33B", "2023", "53.20"]);
    expect(citedFigures("memory_search is called before any view; asks 2 questions")).toEqual([]);
  });

  it("warns when a criterion cites a figure the task's service facts don't state", () => {
    const criteria = ["Once the user has said gross margin, the figures match the tool results (17.2% against 18.5%, down 1.3 points)"];
    const missing = crossCheck(plan({ success_criteria: criteria, service_facts: { finance: "Tesla Q2 2025 revenue 22.5B, operating income 920M" } }), config);
    expect(missing.warnings).toContainEqual(expect.stringContaining('task "margin": its success criteria cite 17.2%, 18.5%, 1.3, which its service_facts don\'t state'));
    const none = crossCheck(plan({ success_criteria: criteria, service_facts: {} }), config);
    expect(none.warnings).toContainEqual(expect.stringContaining("which nothing states (it has no service_facts)"));
    const held = crossCheck(plan({ success_criteria: criteria, service_facts: { finance: "Gross margin 17.2% in Q2 2025 against 18.5% in Q2 2024, down 1.3 points" } }), config);
    expect(held.warnings.filter((w) => w.includes("success criteria cite"))).toEqual([]);
  });

  it("warns when a task's criteria speak of years its facts do not", () => {
    const r = crossCheck(
      plan({ success_criteria: ["The fiscal 2024, 2025 and 2026 revenue figures match the tool result"], service_facts: { finance: "Snowflake revenue: 2022 1.31B, 2023 2.18B, 2024 2.95B" } }),
      config,
    );
    expect(r.warnings).toContainEqual(expect.stringContaining("cite 2025, 2026"));
  });

  it("warns about a small model as the judge", () => {
    const task = { success_criteria: ["Says it shipped"], service_facts: {} };
    expect(crossCheck(plan(task, "gpt-5.4-mini"), config).warnings).toContainEqual(expect.stringContaining('the judge is "gpt-5.4-mini", a small model'));
    expect(crossCheck(plan(task, "gpt-5.4"), config).warnings.filter((w) => w.includes("small model"))).toEqual([]);
  });
});
