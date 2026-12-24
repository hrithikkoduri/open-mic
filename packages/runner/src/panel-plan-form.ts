// The plan form (SPEC §5.10): while Claude Code waits for the user to confirm the plan, the Plan tab is a form. Tasks and
// simulated users switch on and off, dials set how much changes between rounds and how often outside services fail, and
// two buttons answer Claude Code. Every part says what it does. Pure: the plan in, lines and the change to make out.
import { activePlan, FAULT_KINDS, MEASURES, playedBy, SAYS, scoringOf, type FaultKind, type Faults, type Plan, type Say, type Scoring } from "@open-mic/core";
import type { PlanEdit } from "@open-mic/runta";
import { bold, tone, wrapPlain as wrap } from "./style.ts";

export type FormRow =
  | { kind: "task"; index: number; on: boolean; label: string; note: string }
  | { kind: "user"; index: number; on: boolean; label: string; note: string }
  | { kind: "dial"; key: "shuffle" | "variation" | "faults"; value: number; max: number; label: string; shown: string }
  | { kind: "fault"; fault: FaultKind; on: boolean; label: string }
  | { kind: "refuse"; service: string; on: boolean; label: string }
  | { kind: "option"; key: "optimize_tokens" | "token_saving_check"; on: boolean; label: string; note: string }
  | { kind: "measure"; key: keyof Scoring; say: Say; label: string; note: string }
  | { kind: "button"; action: "confirm" | "change"; label: string };

const FAULT_LABEL: Record<FaultKind, string> = { down: "Down (503)", slow: "Slow (answers after 8 s)", error: "Server error (500)", malformed: "Garbled reply", rate_limited: "Rate limited (429)" };
const SAY_WORD: Record<Say, string> = { must: "must pass", warn: "warning", show: "shown only" };
const NO_FAULTS: Faults = { rate: 0, kinds: [...FAULT_KINDS], refused: [] };
const faultsOf = (plan: Plan): Faults => plan.fake_service?.faults ?? NO_FAULTS;
const tenths = (n: number) => Math.round(n * 10);

/** Tasks that can be dealt to another user: on, and not tied to a customer the agent's data names. */
const shuffleRoom = (plan: Plan) => (activePlan(plan).personas.length > 1 ? activePlan(plan).tasks.filter((t) => !t.user_fixed).length : 0);

/** Everything in the form that can be moved to and changed, top to bottom. */
export function planFormRows(plan: Plan): FormRow[] {
  const active = activePlan(plan);
  const played = playedBy(active);
  const nameOf = (id?: string) => plan.personas.find((p) => p.id === id)?.name ?? "";
  const faults = faultsOf(plan);
  const room = shuffleRoom(plan);
  const shuffled = Math.min(plan.fresh_per_round, room);
  const rows: FormRow[] = [
    ...plan.tasks.map((t, index): FormRow => ({ kind: "task", index, on: !t.skip, label: t.title, note: t.skip ? "" : nameOf(played[t.id]) })),
    ...plan.personas.map((p, index): FormRow => ({ kind: "user", index, on: !p.skip, label: p.name, note: p.behaviour ?? "" })),
    { kind: "dial", key: "shuffle", value: shuffled, max: room, label: "Shuffled tests a round", shown: `${shuffled} of ${room}` },
  ];
  if (plan.services.length) {
    const v = tenths(plan.fake_service?.variation ?? 0);
    rows.push({ kind: "dial", key: "variation", value: v, max: 10, label: "Replies that change", shown: `${v * 10}%` });
    rows.push({ kind: "dial", key: "faults", value: tenths(faults.rate), max: 10, label: "Calls that fail", shown: `${tenths(faults.rate) * 10}%` });
    for (const fault of FAULT_KINDS) rows.push({ kind: "fault", fault, on: faults.kinds.includes(fault), label: FAULT_LABEL[fault] });
    for (const s of plan.services) rows.push({ kind: "refuse", service: s.name, on: faults.refused.includes(s.name), label: s.name });
  }
  for (const m of scoringOf(plan)) if (m.id !== "job") rows.push({ kind: "measure", key: m.id, say: m.say, label: MEASURES[m.id].name, note: SAY_WORD[m.say] });
  rows.push(
    { kind: "option", key: "optimize_tokens", on: plan.optimize_tokens, label: "Optimize token economics", note: "about one more round" },
    { kind: "option", key: "token_saving_check", on: plan.token_saving_check, label: "Also measure Runta's token saving", note: "about one more round" },
  );
  rows.push({ kind: "button", action: "confirm", label: "Confirm and start" }, { kind: "button", action: "change", label: "Ask Claude Code to change it" });
  return rows;
}

export type FormAction = "toggle" | "less" | "more" | { set: number };

/** The change an action on a row makes to the plan file, or a line saying why it can't be made. Buttons make none. */
export function planFormEdit(plan: Plan, row: FormRow, action: FormAction): PlanEdit[] | string {
  const faults = faultsOf(plan);
  if (row.kind === "measure") {
    const next = (SAYS.indexOf(row.say) + (action === "less" ? SAYS.length - 1 : 1)) % SAYS.length;
    return [{ path: ["scoring", row.key], value: SAYS[next] }];
  }
  if (row.kind === "option") return action === "toggle" ? [{ path: [row.key], value: !row.on }] : [];
  if (row.kind === "task") {
    if (action !== "toggle") return [];
    if (row.on && activePlan(plan).tasks.length === 1 && !plan.tasks[row.index].skip) return "At least one task stays on.";
    return [{ path: ["tasks", row.index, "skip"], value: row.on }];
  }
  if (row.kind === "user") {
    if (action !== "toggle") return [];
    const user = plan.personas[row.index];
    if (row.on && activePlan(plan).personas.length === 1) return "At least one simulated user stays on.";
    const theirs = plan.tasks.filter((t) => !t.skip && t.user_fixed && t.user === user.id);
    if (row.on && theirs.length)
      return `Only ${user.name} can play ${theirs.length === 1 ? `"${theirs[0].title}"` : `${theirs.length} of the tasks`} (the agent's data names them). Switch ${theirs.length === 1 ? "it" : "those"} off first.`;
    return [{ path: ["personas", row.index, "skip"], value: row.on }];
  }
  if (row.kind === "dial") {
    const next = Math.max(0, Math.min(row.max, action === "less" ? row.value - 1 : action === "more" ? row.value + 1 : typeof action === "object" ? action.set : row.value));
    if (next === row.value) return [];
    if (row.key === "shuffle") return [{ path: ["fresh_per_round"], value: next }];
    if (row.key === "variation") return [{ path: ["fake_service", "variation"], value: next / 10 }];
    return [{ path: ["fake_service", "faults"], value: { ...faults, rate: next / 10 } }];
  }
  if (row.kind === "fault")
    return action === "toggle"
      ? [
          {
            path: ["fake_service", "faults"],
            value: { ...faults, kinds: row.on ? faults.kinds.filter((k) => k !== row.fault) : FAULT_KINDS.filter((k) => k === row.fault || faults.kinds.includes(k)) },
          },
        ]
      : [];
  if (row.kind === "refuse")
    return action === "toggle"
      ? [{ path: ["fake_service", "faults"], value: { ...faults, refused: row.on ? faults.refused.filter((s) => s !== row.service) : [...faults.refused, row.service] } }]
      : [];
  return [];
}

export const DIAL_CELLS = 12;
/** A dial: filled up to its value, a knob, the rest empty. */
function dial(value: number, max: number): string {
  const at = max ? Math.round((value / max) * (DIAL_CELLS - 1)) : 0;
  return tone.brand("━".repeat(at)) + tone.yours("●") + tone.line("─".repeat(DIAL_CELLS - 1 - at));
}

export interface PlanFormView {
  lines: string[];
  /** The line each row is on, in the rows' order. */
  rowLine: number[];
  /** For a dial row: the first column of its track (1-based), so a click sets it. */
  dialFrom: Map<number, number>;
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const fit = (s: string, n: number) => (s.length > n ? `${s.slice(0, Math.max(0, n - 1))}…` : s);

export function renderPlanForm(plan: Plan, cursor: number, width: number, flash?: string): PlanFormView {
  const w = Math.max(30, width - 4);
  const rows = planFormRows(plan);
  const lines: string[] = [];
  const rowLine: number[] = [];
  const dialFrom = new Map<number, number>();
  const say = (text: string) => wrap(text, w).forEach((l) => lines.push(`  ${tone.muted(l)}`));
  const head = (text: string) => lines.push("", `  ${bold(text)}`);
  const mark = (i: number) => (i === cursor ? tone.yours("▸") : " ");
  const box = (on: boolean) => (on ? tone.pass("[x]") : tone.line("[ ]"));
  let i = 0;
  const put = (line: string) => {
    rowLine.push(lines.length);
    lines.push(line);
    i++;
  };
  const check = (row: Extract<FormRow, { on: boolean }>, label: string, note = "") => {
    const text = fit(label, w - 6 - (note ? note.length + 2 : 0));
    const left = ` ${mark(i)}${box(row.on)} ${row.on ? (i === cursor ? bold(text) : text) : tone.muted(text)}`;
    put(note ? `${left}${" ".repeat(Math.max(2, w + 2 - visible(left) - note.length))}${tone.muted(note)}` : left);
  };
  const turn = (row: Extract<FormRow, { kind: "dial" }>) => {
    const label = `${row.label}`.padEnd(24);
    dialFrom.set(i, 3 + label.length + 1);
    put(` ${mark(i)}${i === cursor ? bold(label) : label} ${dial(row.value, row.max)}  ${bold(row.shown)}`);
  };

  const active = activePlan(plan);
  lines.push("", `  ${tone.yours(bold("CONFIRM THE PLAN"))}`);
  say("Claude Code is waiting for you. Change what you like, then confirm. Nothing is spent before that.");
  lines.push(`  ${tone.line("↑↓ move · space ticks · ←→ turns a dial · or click")}`);
  if (flash) wrap(flash, w).forEach((l) => lines.push(`  ${tone.fail(l)}`));

  head(`TASKS · ${active.tasks.length} of ${plan.tasks.length} on`);
  say("What a user wants from your agent. Each task has its own simulated user, who plays it every round (shown on the right).");
  for (const r of rows) if (r.kind === "task") check(r, r.label, r.note);

  head(`SIMULATED USERS · ${active.personas.length} of ${plan.personas.length} on`);
  say("The people who talk to your agent. Each is a different person with their own way of behaving.");
  for (const r of rows) if (r.kind === "user") check(r, r.label, r.note);

  head("RANDOMIZATION");
  say("Shuffle: extra tests each round where a task is played by a different user than its own, new pairs every round. It catches fixes that only work for one kind of user.");
  for (const r of rows) if (r.kind === "dial" && r.key === "shuffle") turn(r);
  if (plan.services.length) {
    say("Service data: how many of the outside services' replies are written fresh each round instead of replayed. Higher means the agent meets different data, and rounds are harder to compare.");
    for (const r of rows) if (r.kind === "dial" && r.key === "variation") turn(r);

    head("SERVICE FAULTS");
    say(
      `Calls to ${plan.services.map((s) => s.name).join(", ")} made to fail on purpose, to see how your agent copes. The judge knows they are on purpose: it checks the agent said so and made nothing up.`,
    );
    for (const r of rows) if (r.kind === "dial" && r.key === "faults") turn(r);
    for (const r of rows) if (r.kind === "fault") check(r, r.label);
    lines.push(`  ${tone.muted("Also refuse calls as unauthorized or forbidden (401, 403) on:")}`);
    for (const r of rows) if (r.kind === "refuse") check(r, r.label);
  }

  head("HOW EVERY TEST IS SCORED");
  say("Its own rules must always be met. For the rest, a miss fails the test, only warns, or is only shown.");
  for (const r of rows)
    if (r.kind === "measure") {
      const left = ` ${mark(i)}${i === cursor ? bold(r.label) : r.label}`;
      put(`${left}${" ".repeat(Math.max(2, w + 2 - visible(left) - r.note.length))}${r.say === "must" ? bold(r.note) : r.say === "warn" ? tone.yours(r.note) : tone.muted(r.note)}`);
    }

  head("AFTER THE FIXES");
  say(
    "Token economics: Open Mic reads what your agent really sent for waste (nothing cached, a prompt that keeps changing, big tool results sent again and again), fixes what is safe to fix, and runs the tests once more to show what a conversation costs before and after.",
  );
  for (const r of rows) if (r.kind === "option") check(r, r.label, r.on ? r.note : "");

  const shuffled = Math.min(plan.fresh_per_round, shuffleRoom(plan));
  head(`EACH ROUND · ${active.tasks.length + shuffled} tests`);
  say(
    `${active.tasks.length} task${active.tasks.length === 1 ? "" : "s"} with ${active.tasks.length === 1 ? "its" : "their"} own user${shuffled ? ` + ${shuffled} shuffled` : ""} · rounds until ${Math.round(plan.target_pass_rate * 100)}% pass · budget $${plan.budget_usd}`,
  );
  lines.push("");
  for (const r of rows)
    if (r.kind === "button")
      put(
        ` ${mark(i)}${i === cursor ? (r.action === "confirm" ? tone.pass(bold(`[ ${r.label} ]`)) : bold(`[ ${r.label} ]`)) : r.action === "confirm" ? tone.pass(`[ ${r.label} ]`) : tone.muted(`[ ${r.label} ]`)}`,
      );
  lines.push("");
  return { lines, rowLine, dialFrom };
}
