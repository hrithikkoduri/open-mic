import { describe, expect, it } from "vitest";
import { Plan } from "./plan.ts";

const plan = {
  version: 1,
  goals: [{ id: "no-double-ask", text: "Books a meeting without asking the same thing twice" }],
  personas: [{ id: "rushed-pm", name: "Rushed PM", clarity: "vague", expertise: "familiar", patience: "low", voice: "short, lowercase, no greetings" }],
  tasks: [
    {
      id: "book-standup",
      title: "Book a recurring standup",
      goal_ids: ["no-double-ask"],
      opening: "Set up a daily standup with the platform team",
      hidden_details: ["9:30 London time", "skip Fridays"],
      success_criteria: ["Creates one recurring event on weekdays except Friday at 09:30 Europe/London"],
      fixtures: [{ service: "calendar", method: "POST", path: "/events", body: { id: "evt_1" } }],
    },
  ],
  seed: 42,
  budget_usd: 5,
  simulator: { model: "gpt-5-mini" },
  judge: { model: "gpt-5-mini" },
};

describe("Plan", () => {
  it("accepts a valid plan and fills defaults", () => {
    const parsed = Plan.parse(plan);
    expect(parsed.fresh_per_round).toBe(5);
    expect(parsed.max_rounds).toBe(4);
    expect(parsed.personas[0].behaviours).toEqual([]);
    expect(parsed.personas[0].tone).toBe("calm");
    expect(parsed.personas[0].language).toBe("en");
    expect(parsed.tasks[0].fixtures[0].status).toBe(200);
  });

  it("rejects a task without success criteria", () => {
    const bad = { ...plan, tasks: [{ ...plan.tasks[0], success_criteria: [] }] };
    expect(Plan.safeParse(bad).success).toBe(false);
  });

  it("accepts single and mixed languages, rejects free text", () => {
    const withLanguage = (language: string) => ({ ...plan, personas: [{ ...plan.personas[0], tone: "angry", language }] });
    expect(Plan.safeParse(withLanguage("es")).success).toBe(true);
    expect(Plan.safeParse(withLanguage("hi+en")).success).toBe(true);
    expect(Plan.safeParse(withLanguage("pt-BR")).success).toBe(true);
    expect(Plan.safeParse(withLanguage("Hinglish")).success).toBe(false);
  });

  it("rejects ids that aren't lowercase slugs", () => {
    const bad = { ...plan, tasks: [{ ...plan.tasks[0], id: "Book Standup" }] };
    expect(Plan.safeParse(bad).success).toBe(false);
  });
});
