import { describe, expect, it } from "vitest";
import { Plan } from "./plan.ts";

const plan = {
  version: 1,
  goals: [{ id: "no-double-ask", text: "Books a meeting without asking the same thing twice" }],
  personas: [{ id: "rushed-pm", name: "Rushed PM", clarity: "vague", expertise: "familiar", patience: "low", voice: "short, lowercase, no greetings" }],
  services: [
    {
      name: "calendar",
      about: "Team calendar: create and list events",
      reply_format: '{"id":"evt_1","start":"2026-12-08T09:30:00Z"}',
      pinned_replies: [{ method: "POST", path: "/events", body: { id: "evt_1" } }],
    },
  ],
  tasks: [
    {
      id: "book-standup",
      title: "Book a recurring standup",
      goal_ids: ["no-double-ask"],
      opening: "Set up a daily standup with the platform team",
      hidden_details: ["9:30 London time", "skip Fridays"],
      success_criteria: ["Creates one recurring event on weekdays except Friday at 09:30 Europe/London"],
      service_facts: { calendar: "The platform team's calendar is empty on weekday mornings" },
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
    expect(parsed.fresh_per_round).toBe(3);
    expect(parsed.max_rounds).toBeUndefined(); // no fixed number of rounds: the budget is the limit
    expect(parsed.personas[0].behaviours).toEqual([]);
    expect(parsed.personas[0].tone).toBe("calm");
    expect(parsed.personas[0].language).toBe("en");
    expect(parsed.services[0].pinned_replies[0].status).toBe(200);
    expect(parsed.tasks[0].service_facts.calendar).toMatch(/empty/);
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

describe("unknown fields", () => {
  it("are errors, so a misspelt or invented field isn't silently dropped", () => {
    const r = Plan.safeParse({ ...plan, tasks: [{ ...plan.tasks[0], user_goal: "You are Taylor" }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("user_goal");
  });
});
