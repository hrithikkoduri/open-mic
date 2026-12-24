// check_plan's cross-checks (SPEC §5.1): things the schemas alone can't catch, because they span the plan,
// the agent's config and the price table. Problems block a run; warnings are advice.
import { corePairs, priceTable, findPrice, playerModels, playersOn, playgroundEndpoint, type AgentConfig, type Plan, type PriceTable } from "@open-mic/core";

export interface CrossCheck {
  problems: string[];
  warnings: string[];
  core_pairs: string[];
  possible_pairs: number;
}

const dupes = (ids: string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];

/** Lower case, no thousands separators or spaces around units: "15.35 B" and "15.35b" read the same. */
/** Every amount a text states, as a plain number: "15.35B", "15.35 billion" and "15,350,000,000" are all 15350000000. */
export function amounts(text: string): number[] {
  return [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(billion|million|thousand|bn|[bmk]\b)?/gi)].map((m) => {
    const unit = (m[2] ?? "").toLowerCase();
    return Number(m[1].replace(/,/g, "")) * (unit.startsWith("b") ? 1e9 : unit.startsWith("m") ? 1e6 : unit ? 1e3 : 1);
  });
}
const years = (text: string) => [...new Set(text.match(/\b(?:19|20)\d{2}\b/g) ?? [])];

/**
 * What a success criterion cites that the simulated world must be able to return: amounts with a unit (15.35B, $480M)
 * and years. Percentages and plain decimals are left out: they are often worked out (a margin from gross profit and
 * revenue), so their absence from the facts proves nothing.
 */
export function citedFigures(text: string): { amounts: string[]; years: string[] } {
  const found = text.match(/\$?\d[\d,]*(?:\.\d+)?\s?(?:billion|million|thousand|bn|[bmk]\b)/gi) ?? [];
  return { amounts: [...new Set(found.map((f) => f.replace(/^\$/, "").trim()))], years: years(text) };
}

export function crossCheck(plan: Plan, config: AgentConfig, prices: PriceTable = priceTable()): CrossCheck {
  const problems: string[] = [];
  const warnings: string[] = [];

  for (const [what, ids] of [
    ["goal", plan.goals.map((g) => g.id)],
    ["persona", plan.personas.map((p) => p.id)],
    ["task", plan.tasks.map((t) => t.id)],
    ["service brief", plan.services.map((s) => s.name)],
  ] as const) {
    for (const id of dupes([...ids])) problems.push(`plan: ${what} id "${id}" is used twice`);
  }

  const goalIds = new Set(plan.goals.map((g) => g.id));
  for (const t of plan.tasks) for (const g of t.goal_ids) if (!goalIds.has(g)) problems.push(`plan: task "${t.id}" names goal "${g}", which isn't in goals`);
  for (const g of plan.goals) if (!plan.tasks.some((t) => t.goal_ids.includes(g.id))) warnings.push(`goal "${g.id}" has no task testing it`);
  const users = new Set(plan.personas.map((p) => p.id));
  for (const t of plan.tasks) {
    if (t.user && !users.has(t.user)) problems.push(`plan: task "${t.id}" names the user "${t.user}", which isn't one of the simulated users (or is switched off)`);
    if (t.user_fixed && !t.user) problems.push(`plan: task "${t.id}" has user_fixed but no user`);
  }
  // A script fails a test where the agent changed something nobody asked for, so it must know both lists.
  const changes = new Set(plan.changes.map((c) => c.tool));
  for (const tool of dupes(plan.changes.map((c) => c.tool))) problems.push(`plan: changes names the tool "${tool}" twice`);
  for (const t of plan.tasks) {
    if (changes.size && !t.asks_for) problems.push(`plan: task "${t.id}" doesn't say which changes its user asks for: add asks_for, with [] when they ask for none`);
    for (const tool of t.asks_for ?? []) if (!changes.has(tool)) problems.push(`plan: task "${t.id}" asks_for "${tool}", which isn't in the plan's changes`);
  }
  if (!changes.size) warnings.push("the plan lists no changes. If the agent has a tool that changes something (books, pays, sends, deletes), list it, so a test fails when the agent does it unasked");
  for (const s of plan.fake_service?.faults?.refused ?? []) if (!plan.services.some((b) => b.name === s)) problems.push(`plan: fake_service.faults.refused names "${s}", which has no brief`);

  const configured = new Set(config.services.map((s) => s.name));
  const briefed = new Set(plan.services.map((s) => s.name));
  for (const name of configured) if (!briefed.has(name)) problems.push(`service "${name}" is in open-mic.yaml but has no brief in the plan, so the fake service would answer 501`);
  for (const name of briefed) if (!configured.has(name)) problems.push(`service brief "${name}" isn't in open-mic.yaml services, so the agent is never pointed at the fake service for it`);
  for (const t of plan.tasks) for (const s of Object.keys(t.service_facts)) if (!briefed.has(s)) problems.push(`plan: task "${t.id}" has facts for service "${s}", which has no brief`);

  const players = playersOn(plan);
  try {
    if (players === "llm") playgroundEndpoint(config, plan.llm);
    playerModels(plan);
  } catch (err) {
    problems.push(`plan: ${(err as Error).message}`);
  }
  // The agent's own models are priced too: the report gives its cost per task.
  const agentModels = config.llm.flatMap((e) => e.models.map((m) => [`agent (${e.name})`, m] as const));
  const models = [
    ...(plan.simulator ? ([["simulator", plan.simulator.model]] as const) : []),
    ...(plan.judge ? ([["judge", plan.judge.model]] as const) : []),
    ...(plan.fake_service?.model ? ([["fake_service", plan.fake_service.model]] as const) : []),
    ...agentModels,
  ];
  for (const [role, model] of models) {
    try {
      findPrice(prices, model);
    } catch {
      problems.push(`plan: ${role} model "${model}" has no price; add it to .open-mic/prices.yaml with its source page`);
    }
  }

  if (plan.tasks.length < 8 || plan.tasks.length > 12) warnings.push(`${plan.tasks.length} tasks; 8–12 (two or three per goal) keep a round to about ten minutes with a steady score`);
  if (plan.personas.length < 3 || plan.personas.length > 5) warnings.push(`${plan.personas.length} personas; 3–5 cover different kinds of users`);
  for (const t of plan.tasks) {
    if (t.hidden_details.length === 0 && t.follow_ups.length === 0)
      warnings.push(`task "${t.id}" has no hidden details and no follow-ups, so its test is one question and one answer: give the user something to be asked for, or something to ask next`);
    else if (t.hidden_details.length === 0) warnings.push(`task "${t.id}" has no hidden details, so it can't test whether the agent asks for what it needs`);
  }
  // What a success criterion cites has to exist in the simulated world, or no agent can pass it (seen on the first
  // end-user run: a criterion named gross margins no simulated reply ever held, and a task was re-dated to 2024-2026
  // while its service still answered for 2022-2024).
  const pinned = JSON.stringify(plan.services.map((s) => s.pinned_replies));
  for (const t of plan.tasks) {
    const cited = citedFigures(t.success_criteria.join(" "));
    const facts = Object.values(t.service_facts).join(" ");
    const world = `${facts} ${pinned} ${t.opening} ${t.hidden_details.join(" ")}`;
    const held = amounts(world);
    const missing = cited.amounts.filter((a) => {
      const [want] = amounts(a);
      return !held.some((h) => Math.abs(h - want) <= want * 0.01);
    });
    // A year the criteria speak of and the facts don't, while the facts do speak of other years: a re-dating half done.
    const factYears = years(world);
    const otherYears = factYears.length ? cited.years.filter((y) => !factYears.includes(y)) : [];
    const gaps = [...missing, ...otherYears];
    if (gaps.length)
      warnings.push(
        `task "${t.id}": its success criteria cite ${gaps.slice(0, 6).join(", ")}, which ${facts ? "its service_facts don't state" : "nothing states (it has no service_facts)"}. The simulated services can only return what the facts hold: add each figure and year to service_facts in the terms the agent's tool reads, or drop it from the criteria`,
      );
  }
  if (plan.fake_service?.model && players === "coding_agent") problems.push("plan: fake_service.model is set, but the user's coding agent plays the services: leave it out");
  if (plan.judge && /mini|nano|haiku|small|lite|flash/i.test(plan.judge.model))
    warnings.push(`the judge is "${plan.judge.model}", a small model: every verdict depends on the judge, and it is one call per test. Use the strongest model the endpoint has with a price`);
  for (const p of plan.personas)
    if (p.behaviours.length === 0)
      warnings.push(`simulated user "${p.id}" has no behaviours: without a couple of concrete things they do (ask for the source, change their mind, push back once), every user talks the same way`);

  return {
    problems,
    warnings,
    core_pairs: corePairs(plan).map((p) => `${p.task_id} × ${p.persona_id}`),
    possible_pairs: plan.tasks.length * plan.personas.length,
  };
}
