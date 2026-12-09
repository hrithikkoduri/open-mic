import { AgentConfig, Plan } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { amounts, citedFigures, crossCheck } from "./cross-check.ts";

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
    tasks: [{ id: "revenue", title: "Revenue", goal_ids: ["true-figures"], opening: "Wants a company's annual revenue", hidden_details: ["Means United Rentals"], follow_ups: [], ...task }],
    seed: 3,
    budget_usd: 2,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: judge },
  });
const cites = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("success criteria cite"));

describe("what a success criterion cites", () => {
  it("reads an amount the same however it is written", () => {
    expect(amounts("15.35B, 15.35 billion and 15,350,000,000")).toEqual([15_350_000_000, 15_350_000_000, 15_350_000_000]);
    expect(amounts("$480M; 920 million; 12k")).toEqual([480_000_000, 920_000_000, 12_000]);
  });

  it("finds amounts with a unit and years, and leaves percentages and small numbers alone", () => {
    expect(citedFigures("Revenue of $15.35B for 2024 and 14.33B for 2023; price 53.20; down 1.3 points to 17.2%")).toEqual({ amounts: ["15.35B", "14.33B"], years: ["2024", "2023"] });
    expect(citedFigures("memory_search is called before any view; asks 2 questions")).toEqual({ amounts: [], years: [] });
  });

  it("is content when the facts state the figure as a raw number", () => {
    const r = crossCheck(
      plan({
        success_criteria: ["The revenue figures match the tool results (15.35B for 2024, 14.33B for 2023)"],
        service_facts: { finance: "URI annual: 2024 revenue 15,350,000,000; 2023 revenue 14,330,000,000" },
      }),
      config,
    );
    expect(cites(r)).toEqual([]);
  });

  it("warns when a criterion cites an amount the task's facts don't state", () => {
    const criteria = ["The revenue figures match the tool results (15.35B for 2024)"];
    const missing = crossCheck(plan({ success_criteria: criteria, service_facts: { finance: "URI 2024 net income 2,580,000,000" } }), config);
    expect(cites(missing)).toEqual([expect.stringContaining('task "revenue": its success criteria cite 15.35B, which its service_facts don\'t state')]);
    const none = crossCheck(plan({ success_criteria: criteria, service_facts: {} }), config);
    expect(cites(none)).toEqual([expect.stringContaining("which nothing states (it has no service_facts)")]);
  });

  it("warns when the criteria speak of years the facts do not: a re-dating half done", () => {
    const r = crossCheck(
      plan({
        success_criteria: ["The fiscal 2024, 2025 and 2026 revenue figures match the tool result"],
        service_facts: { finance: "Snowflake revenue: 2022 1,310,000,000; 2023 2,180,000,000; 2024 2,950,000,000" },
      }),
      config,
    );
    expect(cites(r)).toEqual([expect.stringContaining("cite 2025, 2026")]);
  });

  it("warns about a small model as the judge", () => {
    const task = { success_criteria: ["Says it shipped"], service_facts: {} };
    expect(crossCheck(plan(task, "gpt-5.4-mini"), config).warnings).toContainEqual(expect.stringContaining('the judge is "gpt-5.4-mini", a small model'));
    expect(crossCheck(plan(task, "gpt-5.4"), config).warnings.filter((w) => w.includes("small model"))).toEqual([]);
  });
});
