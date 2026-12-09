// The open-mic panel's tabs beyond Now (SPEC §5.10): Audit (audit.md, readable), Plan (goals, tasks with their last result
// and who plays them, the simulated users) and Rounds (each round's pass rates and failures). Pure renderers, like panel.ts.
import type { TokenEconomicsReport } from "./report.ts";
import { flowMap, MAP_MIN_WIDTH, type Where } from "./panel-map.ts";
import { journey } from "@open-mic/core";
import { renderMarkdown } from "./panel-markdown.ts";
import { bold, tone } from "./style.ts";

export const TABS = ["Audit", "Plan", "Rounds", "Map"] as const;
export type Tab = (typeof TABS)[number];

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;

/** The view's tab bar: the open tab in bold bright with a red underline, the others grey; and each tab's columns, for clicks. */
export function tabBar(open: Tab, width: number): { lines: string[]; ranges: Array<{ tab: Tab; from: number; to: number }> } {
  const ranges: Array<{ tab: Tab; from: number; to: number }> = [];
  let col = 3; // after the two-space margin, 1-based
  const parts = TABS.map((t, i) => {
    const label = `${t} ${i + 1}`;
    ranges.push({ tab: t, from: col, to: col + label.length - 1 });
    col += label.length + 3;
    return t === open ? tone.brand(bold(t)) + tone.line(` ${i + 1}`) : tone.muted(t) + tone.line(` ${i + 1}`);
  });
  const under = ranges.map((r) => (r.tab === open ? tone.yours("━".repeat(r.to - r.from + 1)) : tone.line("─".repeat(r.to - r.from + 1)))).join(tone.line("───"));
  return { lines: [`  ${parts.join("   ")}`, `  ${under}${tone.line("─".repeat(Math.max(0, width - 4 - visible(under))))}`], ranges };
}

/** Text in lines of at most `width` characters, later lines indented by `indent`. */
function wrap(text: string, width: number, indent = ""): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const limit = lines.length ? width - indent.length : width;
    if (line && line.length + 1 + word.length > limit) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.map((l, i) => (i ? indent + l : l));
}

/** audit.md, readable in the panel (panel-markdown.ts). */
export function auditTab(markdown: string | undefined, width: number, where: Where = "your laptop"): string[] {
  // Before the audit: the map of how a run goes. In a pane too narrow for its boxes, the same steps as a list.
  if (!markdown && width >= MAP_MIN_WIDTH + 4) return flowMap(width, where);
  if (!markdown) {
    // Before the audit: how it all goes, the same five steps as Claude Code's welcome.
    const out = ["", `  ${tone.brand(bold("How Open Mic works"))}`, ""];
    for (const j of journey("In this panel: your move is always at the top")) {
      out.push(`  ${bold(j.step)}`);
      for (const l of wrap(j.what, width - 6)) out.push(`    ${l}`);
      out.push(`    ${tone.muted(`needs: ${j.needs}`)}`);
    }
    return [...out, "", `  ${tone.muted("Nothing is spent until you approve a plan and its budget.")}`];
  }
  return renderMarkdown(markdown, width);
}

export interface PlanSummary {
  goals: Array<{ id: string; text: string }>;
  tasks: Array<{ id: string; title: string; goal_ids: string[]; opening?: string; hidden_details?: string[]; follow_ups?: string[]; success_criteria?: string[] }>;
  /** The simulated users: `name` is the person's name when `behaviour` is set (an older plan's name is the behaviour). */
  personas: Array<{ id: string; name: string; behaviour?: string; voice?: string }>;
  /** The outside services the fake service stands in for, and how its replies vary and fail. */
  services?: Array<{ name: string }>;
  fake_service?: { variation?: number; faults?: { rate: number; kinds: string[]; refused: string[] } };
  /** Which simulated user plays each task in its core pair (the same every round): task id → persona id. */
  played?: Record<string, string>;
  /** New pairs each round, on top of the core pairs. */
  freshPerRound?: number;
  /** The pass rate the rounds aim for. */
  target?: number;
}

/** A tab's lines, and the line each selectable item is on (for the cursor and scrolling). */
export interface Listing {
  lines: string[];
  items: number[];
}

/** The cursor: a red bar before the selected row. */
const cursor = (on: boolean) => (on ? tone.yours("▌") : " ");
/** An item's details, opened in place under it: a bright rule down their left edge, then a blank line. */
const nested = (detail: string[]) => [...detail.map((l) => `  ${tone.brand("│")} ${l}`), ""];
/** The width the details under an item get. */
export const detailWidth = (width: number) => width - 4;

/** Goals, the tasks by name with their result in the last round (✓ passed, ✗ failed, · not run) and who plays them, and the simulated users. */
export function planTab(plan: PlanSummary | undefined, lastResults: Record<string, boolean | undefined>, width: number, selected = -1, detail?: string[]): Listing {
  if (!plan) return { lines: ["", `  ${tone.muted("No plan yet. Claude Code writes it after")}`, `  ${tone.muted("reading your agent.")}`], items: [] };
  const w = width - 4;
  const lines: string[] = ["", `  ${tone.muted("GOALS")}`];
  // Each goal's name: its text up to the first full stop or colon. The panel names the goals; the plan holds their full text.
  plan.goals.forEach((g, i) => wrap(g.text.split(/(?<=\.)\s|:\s/)[0], w - 3, "   ").forEach((l, j) => lines.push(`  ${j ? "" : tone.yours(bold(`${i + 1}  `))}${l}`)));
  lines.push("", `  ${tone.muted(`TASKS · ${plan.tasks.length}`)}${tone.line("   ↑↓ enter")}`);
  if (plan.played) lines.push(`  ${tone.line(`every round: each task with its own user (shown)${plan.freshPerRound ? `, plus ${plan.freshPerRound} shuffled` : ""}`)}`);
  const items: number[] = [];
  // A bordered table, like the rounds': last result, task, the simulated user who brings it, and the goal it tests.
  const goalNumbers = (t: PlanSummary["tasks"][number]) => t.goal_ids.map((g) => plan.goals.findIndex((x) => x.id === g) + 1).join(",");
  const userOf = (t: PlanSummary["tasks"][number]) => {
    const user = plan.personas.find((p) => p.id === plan.played?.[t.id]);
    return (user?.behaviour ? user.name : user?.name.toLowerCase()) ?? ""; // a person's name keeps its capitals
  };
  const goalW = Math.max(4, ...plan.tasks.map((t) => goalNumbers(t).length));
  const userW = Math.min(20, Math.max(14, ...plan.tasks.map((t) => userOf(t).length)));
  const taskW = Math.max(10, w - 2 - 13 - userW - goalW);
  const fit = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t.padEnd(n));
  const rule = (l: string, m: string, r: string) => `  ${tone.line(l + "─".repeat(3) + m + "─".repeat(taskW + 2) + m + "─".repeat(userW + 2) + m + "─".repeat(goalW + 2) + r)}`;
  const bar = tone.line("│");
  lines.push(rule("┌", "┬", "┐"));
  lines.push(`  ${bar}   ${bar} ${tone.muted(fit("Task", taskW))} ${bar} ${tone.muted(fit("Simulated user", userW))} ${bar} ${tone.muted(fit("Goal", goalW))} ${bar}`);
  lines.push(rule("├", "┼", "┤"));
  plan.tasks.forEach((t, i) => {
    const r = lastResults[t.id];
    const mark = r === true ? tone.pass("✓") : r === false ? tone.fail("✗") : tone.line("·");
    const title = fit(t.title, taskW);
    items.push(lines.length);
    lines.push(`${cursor(i === selected)} ${bar} ${mark} ${bar} ${i === selected ? bold(title) : title} ${bar} ${fit(userOf(t), userW)} ${bar} ${tone.yours(bold(fit(goalNumbers(t), goalW)))} ${bar}`);
  });
  lines.push(rule("└", "┴", "┘"));
  const picked = plan.tasks[selected];
  if (picked && detail) lines.push("", `  ${bold(picked.title)}  ${tone.muted(`with ${userOf(picked)}`)}`, ...nested(detail));
  lines.push("", `  ${tone.muted(`SIMULATED USERS · ${plan.personas.length}`)}`);
  for (const p of plan.personas) {
    const about = p.behaviour ?? p.voice ?? "";
    lines.push(`  ${tone.yours("●")} ${bold(p.name)}${about ? tone.muted(` · ${about.slice(0, Math.max(0, w - p.name.length - 6))}`) : ""}`);
  }
  // What changes from round to round, and what is made to fail: the dials the user set in the plan form.
  lines.push("", `  ${tone.muted("BETWEEN ROUNDS")}`);
  lines.push(`  ${tone.yours(bold(String(plan.freshPerRound ?? 0)))} shuffled test${plan.freshPerRound === 1 ? "" : "s"} a round ${tone.muted("(a task with a user other than its own)")}`);
  if (plan.services?.length) {
    const faults = plan.fake_service?.faults;
    const refused = faults?.refused.length ? `; 401 and 403 on ${faults.refused.join(", ")}` : "";
    lines.push(`  ${tone.yours(bold(`${Math.round((plan.fake_service?.variation ?? 0) * 100)}%`))} of service replies written fresh each round`);
    for (const l of wrap(
      faults?.rate
        ? `${Math.round(faults.rate * 100)}% of service calls fail on purpose (${faults.kinds.join(", ").replace("rate_limited", "rate limited")}${refused})`
        : "No service calls fail on purpose",
      w,
    ))
      lines.push(`  ${l.replace(/^\d+%/, (n) => tone.yours(bold(n)))}`);
  }
  return { lines, items };
}

/** One test in a round: which task, which simulated user, core or new, and how it went. */
export interface RoundPair {
  task_id: string;
  persona_id: string;
  kind: "core" | "fresh";
  status: string;
  pass?: boolean;
  reason?: string;
}

export interface RoundSummary {
  n: number;
  running: boolean;
  core?: number;
  fresh?: number;
  pairs: RoundPair[];
}

/** Names for the Rounds view: a task's title and a simulated user's label. */
export interface RoundNames {
  task: (id: string) => string;
  persona: (id: string) => string;
}

const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);
const finished = (p: RoundPair) => p.status === "done" || p.status === "error" || p.status === "skipped";

/**
 * Each round, newest first: its counts and pass rates, then every test in it: ✓ passed, ✗ failed (the judge's reason
 * under it), ● running, · waiting; the task, the simulated user, core or new. Each one is selectable; Enter shows its
 * conversation under it (a running one live).
 */
/**
 * A small chart above the rounds: one bar per round, its pass rate on the repeat tests (green once it reaches the
 * target, red below), the target marked ┊, and the new tests' rate beside it.
 */
function passChart(rounds: RoundSummary[], width: number, target: number): string[] {
  const done = rounds.filter((r) => r.core !== undefined);
  if (!done.length) return [];
  const barW = Math.max(10, width - 30);
  const mark = Math.min(barW - 1, Math.round(target * barW));
  const out = [`  ${bold("Pass rate by round")}${" ".repeat(Math.max(2, barW - 6))}${tone.muted(`target ${pct(target)} ┊`)}`];
  for (const r of done) {
    const filled = Math.round((r.core ?? 0) * barW);
    const good = (r.core ?? 0) >= target;
    const bar = [...Array(barW)].map((_, i) => (i < filled ? (good ? tone.pass("█") : tone.yours("█")) : i === mark ? tone.muted("┊") : tone.line("░"))).join("");
    out.push(`  ${tone.muted(`Round ${r.n}`.padEnd(9))}${bar} ${bold(pct(r.core).padStart(4))}${tone.muted(`  new ${pct(r.fresh)}`)}`);
  }
  return [...out, ""];
}

/** What the token fixes changed: one conversation with the agent, before and after, as two bars to the same scale. */
export function tokenChart(e: TokenEconomicsReport | undefined, width: number): string[] {
  if (!e || !e.usd_per_conversation.before) return [];
  const usd = (x: number) => (x < 0.995 ? `$${x.toFixed(3)}` : `$${x.toFixed(2)}`);
  const k = (n: number) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 99_950 ? 1 : 0)}k`);
  const barW = Math.max(10, width - 44);
  const most = Math.max(e.usd_per_conversation.before, e.usd_per_conversation.after);
  const bar = (x: number, paint: (s: string) => string) => {
    const filled = Math.max(1, Math.round((x / most) * barW));
    return paint("█".repeat(filled)) + tone.line("░".repeat(barW - filled));
  };
  const pct = e.usd_per_conversation.change_pct;
  const less = pct < 0;
  const still = e.pass_rate.after >= e.pass_rate.before;
  return [
    `  ${bold("Token fixes")}  ${tone.muted(`one conversation with your agent, over ${e.conversations} tests`)}`,
    `  ${tone.muted("before".padEnd(9))}${bar(e.usd_per_conversation.before, tone.muted)} ${bold(usd(e.usd_per_conversation.before).padStart(7))}${tone.muted(`  ${k(e.input_tokens_per_conversation.before)} tokens`)}`,
    `  ${tone.muted("after".padEnd(9))}${bar(e.usd_per_conversation.after, less ? tone.pass : tone.yours)} ${bold(usd(e.usd_per_conversation.after).padStart(7))}${tone.muted(`  ${k(e.input_tokens_per_conversation.after)} tokens`)}`,
    `  ${(less ? tone.pass : tone.yours)(bold(`${pct > 0 ? "+" : ""}${pct}% cost a conversation`))}${tone.muted(`   ${still ? "tests still pass" : "fewer tests pass than before"}: ${Math.round(e.pass_rate.after * 100)}% (was ${Math.round(e.pass_rate.before * 100)}%)`)}`,
    "",
  ];
}

export function roundsTab(rounds: RoundSummary[], width: number, selected = -1, detail?: string[], names?: RoundNames, target = 0.9, tokens?: TokenEconomicsReport): Listing {
  if (!rounds.length) {
    const text =
      "No round has started yet. On the playground computer, Claude Code first installs your agent, checks it can talk to it and runs one test; the NOW line above says which step. Round 1 shows here when it starts.";
    return { lines: ["", ...wrap(text, width - 4).map((l) => `  ${tone.muted(l)}`)], items: [] };
  }
  const w = width - 4;
  const lines: string[] = ["", ...passChart(rounds, w, target), ...tokenChart(tokens, w)];
  const items: number[] = [];
  for (const r of [...rounds].reverse()) {
    const passed = r.pairs.filter((p) => p.pass === true).length;
    const failed = r.pairs.filter((p) => p.status === "done" && p.pass === false).length;
    const broke = r.pairs.filter((p) => p.status === "error").length; // could not run: not a result
    const running = r.pairs.filter((p) => p.status === "running").length;
    const waiting = r.pairs.filter((p) => !finished(p) && p.status !== "running").length;
    const done = r.pairs.filter(finished).length;
    // A filled bar per round: which round and its state, then the counts with their marks, then the pass rates.
    const state = r.running ? tone.brand(bold("running")) : failed ? tone.fail(bold("done")) : tone.pass(bold("done"));
    const left = ` ${bold(`ROUND ${r.n}`)}  ${state}`;
    const right = `${done} of ${r.pairs.length} done `;
    lines.push(`  ${tone.headerBg(left + " ".repeat(Math.max(1, w - visible(left) - right.length)) + tone.muted(right))}`);
    const counts = [
      passed && tone.pass(`✓ ${passed} passed`),
      failed && tone.fail(`✗ ${failed} failed`),
      broke && tone.muted(`! ${broke} couldn't run`),
      running && tone.brand(`● ${running} running`),
      waiting && tone.muted(`· ${waiting} waiting`),
    ].filter(Boolean);
    lines.push(`  ${counts.join("   ")}`);
    lines.push(`  ${tone.muted("repeat tests")} ${bold(pct(r.core))}   ${tone.muted("new tests")} ${bold(pct(r.fresh))}${r.running ? tone.muted("   (rates when the round ends)") : ""}`, "");
    // A bordered table: result, task, simulated user, how often it runs. The picked test opens below the table.
    const userOf = (p: RoundPair) => names?.persona(p.persona_id) ?? p.persona_id;
    const runsW = 11;
    const userW = Math.min(20, Math.max(14, ...r.pairs.map((p) => userOf(p).length)));
    const taskW = Math.max(10, w - 2 - 13 - userW - runsW);
    const fit = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t.padEnd(n));
    const rule = (l: string, m: string, r2: string) => `  ${tone.line(l + "─".repeat(3) + m + "─".repeat(taskW + 2) + m + "─".repeat(userW + 2) + m + "─".repeat(runsW + 2) + r2)}`;
    const bar = tone.line("│");
    lines.push(rule("┌", "┬", "┐"));
    lines.push(`  ${bar}   ${bar} ${tone.muted(fit("Task", taskW))} ${bar} ${tone.muted(fit("Simulated user", userW))} ${bar} ${tone.muted(fit("Runs", runsW))} ${bar}`);
    lines.push(rule("├", "┼", "┤"));
    let picked: RoundPair | undefined;
    for (const p of r.pairs) {
      const on = items.length === selected;
      if (on) picked = p;
      items.push(lines.length);
      const mark = p.pass === true ? tone.pass("✓") : p.status === "error" ? tone.muted("!") : p.pass === false ? tone.fail("✗") : p.status === "running" ? tone.brand("●") : tone.line("·");
      const task = fit(names?.task(p.task_id) ?? p.task_id, taskW);
      lines.push(
        `${on ? tone.yours("▌") : " "} ${bar} ${mark} ${bar} ${on ? bold(task) : task} ${bar} ${fit(userOf(p), userW)} ${bar} ${tone.muted(fit(p.kind === "core" ? "every round" : "this round", runsW))} ${bar}`,
      );
    }
    lines.push(rule("└", "┴", "┘"));
    lines.push(...wrap("Every round: the same task and user each round, to see progress. This round: a new pairing, to catch fixes that only fit the old tests.", w).map((l) => `  ${tone.line(l)}`));
    if (picked) {
      lines.push("", `  ${bold(names?.task(picked.task_id) ?? picked.task_id)}  ${tone.muted(`with ${userOf(picked)}`)}`);
      if (detail) lines.push(...nested(detail));
      else if ((picked.pass === false || picked.status === "error") && picked.reason) {
        for (const l of wrap(picked.reason, w - 2)) lines.push(`  ${tone.muted(l)}`);
        lines.push(`  ${tone.line("enter shows the conversation")}`);
      }
    }
    lines.push("");
  }
  if (items.length) lines.push(`  ${tone.line("↑↓ pick a test · enter shows its conversation below the table")}`);
  return { lines, items };
}
