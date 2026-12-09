import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeState } from "@agent-playground/runner";
import { describe, expect, it } from "vitest";
import { prSteps, roundsGuide } from "./rounds-guide.ts";

const PLAN = `version: 1
goals: [{ id: g, text: Never changes the wrong booking }]
personas:
  - { id: p1, name: Calm traveller, clarity: precise, expertise: familiar, patience: high, voice: plain }
  - { id: p2, name: Rushed traveller, clarity: vague, expertise: novice, patience: low, voice: short }
tasks:
  - { id: t1, title: Seat change, goal_ids: [g], opening: Wants seat 12C, success_criteria: [done] }
  - { id: t2, title: Meal change, goal_ids: [g], opening: Wants a vegan meal, success_criteria: [done] }
seed: 1
fresh_per_round: 1
target_pass_rate: 0.8
max_rounds: 3
budget_usd: 4
simulator: { model: gpt-5.4-mini }
judge: { model: gpt-5.4-mini }
`;

function playground() {
  const repo = mkdtempSync(join(tmpdir(), "apl-rg-"));
  mkdirSync(join(repo, ".agent-playground", "wrong-booking"), { recursive: true });
  writeFileSync(join(repo, ".agent-playground", "wrong-booking", "plan.yaml"), PLAN);
  return { repo, name: "wrong-booking" };
}

describe("rounds_guide", () => {
  it("before any round: talk first, then install, test once and run the rounds without asking again", () => {
    const g = roundsGuide(playground());
    expect(g).toMatchObject({
      playground: "wrong-booking",
      branch: "agent-playground/wrong-booking",
      goals: ["Never changes the wrong booking"],
      tasks: ["t1: Seat change", "t2: Meal change"],
      stop_rules: { target: "core and fresh pass rates both at least 80%", rounds: "at most 3 (the user's cap)", budget_usd: 4, spent_usd: 0 },
      rounds_so_far: [],
    });
    expect(g.pairs_per_round.fresh).toBe(1);
    expect(g.guide).toContain("Talk first");
    expect(g.guide).toContain("don't ask again");
    expect(g.guide).toContain("setup_agent_computer (installs their agent on its locked computer");
    expect(g.guide).not.toContain('"Start the rounds"');
    expect(g.guide).toContain("commit_round n");
  });

  it("after rounds have run: says where it stands and carries on without asking again", () => {
    const pg = playground();
    writeState(pg, {
      playground_id: pg.name,
      status: "fixing",
      budget: { limit_usd: 4, spent_usd: 1, warned: false },
      rounds: [{ n: 1, status: "done", started_at: "2026-12-08T06:00:00.000Z", pairs: [], usd: 1, core_pass_rate: 0.5, fresh_pass_rate: 0 }],
    });
    const g = roundsGuide(pg);
    expect(g.guide).toContain("already said yes");
    expect(g.guide).not.toContain("Talk first");
    expect(g.rounds_so_far).toHaveLength(1);
  });

  it("once a stop rule is hit, leads with it", () => {
    const pg = playground();
    writeState(pg, {
      playground_id: pg.name,
      status: "fixing",
      budget: { limit_usd: 4, spent_usd: 2, warned: false },
      rounds: [{ n: 2, status: "done", started_at: "2026-12-08T06:00:00.000Z", pairs: [], usd: 1, core_pass_rate: 1, fresh_pass_rate: 1 }],
    });
    const g = roundsGuide(pg);
    expect(g.stop?.reason).toBe("target_met");
    expect(g.guide.startsWith("The rounds are over")).toBe(true);
  });
});

describe("the PR step", () => {
  it("uses plain git and gh, credits Runta, into the base branch setup recorded", () => {
    const steps = prSteps({ repo: "/work/r", name: "wrong-booking" }, { owner: "o", name: "r", base_branch: "m5-plan" }, "https://8080-x.runta.dev/?t=tok");
    expect(steps).toContain("git push -u origin agent-playground/wrong-booking");
    expect(steps).toContain("gh pr create -R o/r --base m5-plan --head agent-playground/wrong-booking --label tested-on-runta");
    expect(steps).toContain('--title "<what changed, in a few plain words>"');
    expect(steps).toContain("Tested and fixed on [Runta](https://runta.com) against simulated users.");
    expect(steps).toContain("Every conversation and verdict: https://8080-x.runta.dev/?t=tok");
  });

  it("says there is no PR when no GitHub repo is connected", () => {
    expect(prSteps({ repo: "/work/r", name: "p" }, undefined)).toContain("no PR");
  });
});
