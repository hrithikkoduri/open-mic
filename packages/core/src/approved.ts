// What the user approved, and what may change after that. A run fixes the agent, never the test: once the user has
// approved the plan, what a test checks (its goals, its success criteria, the pass target, which tests and users are in,
// the dials) stays as approved until they approve a plan again. The one thing that may still change is how a test is
// delivered (how the simulated user opens, what a service answers), and only to fix a bug in the test itself. Each
// such fix is kept with its reason, so anyone reading the run sees it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEFAULT_SCORING, MEASURES, type Scoring } from "./measures.ts";
import type { Plan } from "./plan.ts";
import { playgroundDir, stateDir, type PlaygroundRef } from "./playgrounds.ts";

export interface Approved {
  approved_at: string;
  /** The whole plan as the user approved it. */
  plan: Plan;
}

/** A change to how the tests are delivered, made between two rounds to fix a bug in the test itself. */
export interface TestFix {
  /** The round that first ran with it. */
  round: number;
  at: string;
  /** What changed, one line each. */
  what: string[];
  /** The bug in the test this fixes, in Claude Code's words. */
  why: string;
}

export const approvedFile = (pg: PlaygroundRef) => join(playgroundDir(pg), "approved.json");
const lastRunFile = (pg: PlaygroundRef) => join(stateDir(pg), "plan-last-round.json");
const fixesFile = (pg: PlaygroundRef) => join(stateDir(pg), "test-fixes.json");

const readJson = <T>(file: string): T | undefined => {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined;
  } catch {
    return undefined;
  }
};
const writeJson = (file: string, value: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
};

export const readApproved = (pg: PlaygroundRef) => readJson<Approved>(approvedFile(pg));
export const writeApproved = (pg: PlaygroundRef, plan: Plan, at = new Date()) => writeJson(approvedFile(pg), { approved_at: at.toISOString(), plan } satisfies Approved);
export const readTestFixes = (pg: PlaygroundRef) => readJson<TestFix[]>(fixesFile(pg)) ?? [];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const quoted = (s: string) => `"${s.length > 160 ? `${s.slice(0, 159)}…` : s}"`;
const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

/** What differs between two lists of sentences: the ones that went, and the ones that came. */
function sentences(label: string, was: string[], now: string[]): string[] {
  const gone = was.filter((s) => !now.includes(s));
  const came = now.filter((s) => !was.includes(s));
  // One went and one came: it was rewritten.
  if (gone.length === 1 && came.length === 1) return [`${label} was rewritten. Approved: ${quoted(gone[0])} Now: ${quoted(came[0])}`];
  return [...gone.map((s) => `${label} was removed: ${quoted(s)}`), ...came.map((s) => `${label} was added: ${quoted(s)}`)];
}

/**
 * How what is checked differs from what the user approved: one line per difference, none when it is as approved.
 * These never change during a run, whatever the reason.
 */
export function checksChanged(approved: Plan, now: Plan): string[] {
  const out: string[] = [];
  const goals = byId(now.goals);
  for (const g of approved.goals) {
    const n = goals.get(g.id);
    if (!n) out.push(`goal "${g.id}" was removed`);
    else if (n.text !== g.text) out.push(`goal "${g.id}" was rewritten. Approved: ${quoted(g.text)} Now: ${quoted(n.text)}`);
  }
  for (const g of now.goals) if (!approved.goals.some((a) => a.id === g.id)) out.push(`goal "${g.id}" was added`);

  const tasks = byId(now.tasks);
  for (const t of approved.tasks) {
    const n = tasks.get(t.id);
    if (!n) {
      out.push(`task "${t.id}" was removed`);
      continue;
    }
    out.push(...sentences(`task "${t.id}": a success criterion`, t.success_criteria, n.success_criteria));
    if (!same([...t.goal_ids].sort(), [...n.goal_ids].sort())) out.push(`task "${t.id}": the goals it tests changed`);
    if (!same(t.asks_for, n.asks_for)) out.push(`task "${t.id}": which changes its user asks for changed`);
    if (t.skip !== n.skip) out.push(`task "${t.id}" was switched ${n.skip ? "off" : "on"}`);
    if (t.user !== n.user || t.user_fixed !== n.user_fixed) out.push(`task "${t.id}": the simulated user who plays it changed`);
  }
  for (const t of now.tasks) if (!approved.tasks.some((a) => a.id === t.id)) out.push(`task "${t.id}" was added`);

  const users = byId(now.personas);
  for (const p of approved.personas) {
    const n = users.get(p.id);
    if (!n) out.push(`simulated user "${p.id}" was removed`);
    else if (p.skip !== n.skip) out.push(`simulated user "${p.id}" was switched ${n.skip ? "off" : "on"}`);
  }
  for (const p of now.personas) if (!approved.personas.some((a) => a.id === p.id)) out.push(`simulated user "${p.id}" was added`);

  // Plans approved before there were measures were scored the way a new plan is by default.
  const [was, is] = [approved.scoring ?? DEFAULT_SCORING, now.scoring];
  for (const id of Object.keys(was) as Array<keyof Scoring>) if (was[id] !== is[id]) out.push(`what a miss does on "${MEASURES[id].name}" went from ${was[id]} to ${is[id]}`);
  if (!same(approved.changes ?? [], now.changes)) out.push("the list of the agent's tools that change something changed");

  if (approved.target_pass_rate !== now.target_pass_rate) out.push(`the pass target went from ${approved.target_pass_rate} to ${now.target_pass_rate}`);
  if (approved.seed !== now.seed) out.push("the seed that deals users to tasks changed");
  if (approved.fresh_per_round !== now.fresh_per_round) out.push(`shuffled tests a round went from ${approved.fresh_per_round} to ${now.fresh_per_round}`);
  if ((approved.fake_service?.variation ?? 0) !== (now.fake_service?.variation ?? 0)) out.push("how much the services' replies change between rounds changed");
  if (!same(approved.fake_service?.faults, now.fake_service?.faults)) out.push("how often, and how, calls to services are made to fail changed");
  if (approved.optimize_tokens !== now.optimize_tokens) out.push(`optimizing token economics was switched ${now.optimize_tokens ? "on" : "off"}`);
  if (approved.token_saving_check !== now.token_saving_check) out.push(`measuring Runta's token saving was switched ${now.token_saving_check ? "on" : "off"}`);
  return out;
}

/** How the delivery of the tests differs between two plans: what the simulated users and services are told. */
export function deliveryChanged(before: Plan, now: Plan): string[] {
  const out: string[] = [];
  const was = byId(before.tasks);
  for (const t of now.tasks) {
    const b = was.get(t.id);
    if (!b) continue; // a task that came or went is a change to what is checked
    const parts = [
      ...(b.opening !== t.opening ? ["what the simulated user opens with"] : []),
      ...(!same(b.hidden_details, t.hidden_details) ? ["the details they hold back"] : []),
      ...(!same(b.follow_ups, t.follow_ups) ? ["what they ask next"] : []),
      ...(!same(b.service_facts, t.service_facts) ? ["what the services hold"] : []),
      ...(!same(
        { ...b, asks_for: 0, opening: 0, hidden_details: 0, follow_ups: 0, service_facts: 0, success_criteria: 0, goal_ids: 0, skip: 0, user: 0, user_fixed: 0 },
        { ...t, asks_for: 0, opening: 0, hidden_details: 0, follow_ups: 0, service_facts: 0, success_criteria: 0, goal_ids: 0, skip: 0, user: 0, user_fixed: 0 },
      )
        ? ["its title or setup"]
        : []),
    ];
    if (parts.length) out.push(`task "${t.id}": ${parts.join(", ")}`);
  }
  const users = byId(before.personas);
  for (const p of now.personas) {
    const b = users.get(p.id);
    if (b && !same({ ...b, skip: 0 }, { ...p, skip: 0 })) out.push(`simulated user "${p.id}": how they behave or write`);
  }
  const services = new Map(before.services.map((s) => [s.name, s]));
  for (const s of now.services) {
    const b = services.get(s.name);
    if (!b) out.push(`service "${s.name}" was added`);
    else if (!same(b, s)) out.push(`service "${s.name}": how it replies`);
  }
  for (const s of before.services) if (!now.services.some((n) => n.name === s.name)) out.push(`service "${s.name}" was removed`);
  if (!same([before.simulator, before.judge, before.fake_service?.model, before.llm], [now.simulator, now.judge, now.fake_service?.model, now.llm]))
    out.push("the models that play the users, the services or the judge");
  return out;
}

export interface PlanGuard {
  /** Why the round can't start, when it can't. */
  refuse?: { error: string; changed: string[]; next: string };
  /** The test fix this round starts with, when the delivery changed and a reason was given. */
  fix?: TestFix;
}

/**
 * Before a round starts: is what is checked still as approved, and is every change to the delivery explained?
 * `hasRounds` says rounds have already run here, so a missing approval is not a first run but a file that went.
 */
export function guardPlan(pg: PlaygroundRef, now: Plan, round: number, hasRounds: boolean, why?: string): PlanGuard {
  const approved = readApproved(pg);
  if (!approved) {
    if (hasRounds)
      return {
        refuse: {
          error: `the plan the user approved (${approvedFile(pg)}) is gone, so the round can't be checked against it`,
          changed: [],
          next: "Put the file back from git stash or your own copy. If it can't be recovered, stop and tell the user: they approve the plan again from their laptop.",
        },
      };
    return {}; // approved in chat, with no form: the first round's plan is the approved one (lockPlan)
  }
  const checks = checksChanged(approved.plan, now);
  if (checks.length)
    return {
      refuse: {
        error: "what the tests check has changed since the user approved the plan. A run fixes the agent, never the test",
        changed: checks,
        next: "Put each of these back exactly as approved (the approved plan is in approved.json beside plan.yaml). If you think a criterion is wrong, leave it, keep the agent's result as it is, and say so in the report: only the user changes what is checked, by approving a plan again.",
      },
    };
  const delivery = deliveryChanged(readJson<Plan>(lastRunFile(pg)) ?? approved.plan, now);
  if (!delivery.length) return {};
  if (!why?.trim())
    return {
      refuse: {
        error: "how the tests are delivered has changed since the last round, with no reason given",
        changed: delivery,
        next: "A test's delivery changes only to fix a bug in the test itself (the simulated user gave away what it should hold back, a service answered against its facts). If each of these is such a fix, start_round again with test_fix_why saying which bug each one fixes; it is shown to the user. If one of them makes a test easier for the agent to pass, put it back.",
      },
    };
  return { fix: { round, at: new Date().toISOString(), what: delivery, why: why.trim() } };
}

/** The round is starting: remember the plan it runs with, and the test fix it starts with if there is one. */
export function lockPlan(pg: PlaygroundRef, now: Plan, fix?: TestFix): void {
  if (!readApproved(pg)) writeApproved(pg, now);
  writeJson(lastRunFile(pg), now);
  if (fix) writeJson(fixesFile(pg), [...readTestFixes(pg).filter((f) => f.round !== fix.round), fix]);
}
