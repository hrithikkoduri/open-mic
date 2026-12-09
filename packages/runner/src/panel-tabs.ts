// The apl panel's tabs beyond Now (SPEC §5.10): Audit (audit.md, readable), Plan (goals, tasks with their last result
// and who plays them, the simulated users) and Rounds (each round's pass rates and failures). Pure renderers, like panel.ts.
import { journey } from "@agent-playground/core";
import { renderMarkdown } from "./panel-markdown.ts";
import { bold, tone } from "./style.ts";

export const TABS = ["Audit", "Plan", "Rounds"] as const;
export type Tab = (typeof TABS)[number];

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;

/** The view's tab bar: the open tab in bold violet with an underline, the others grey; and each tab's columns, for clicks. */
export function tabBar(open: Tab, width: number): { lines: string[]; ranges: Array<{ tab: Tab; from: number; to: number }> } {
  const ranges: Array<{ tab: Tab; from: number; to: number }> = [];
  let col = 3; // after the two-space margin, 1-based
  const parts = TABS.map((t, i) => {
    const label = `${t} ${i + 1}`;
    ranges.push({ tab: t, from: col, to: col + label.length - 1 });
    col += label.length + 3;
    return t === open ? tone.brand(bold(t)) + tone.line(` ${i + 1}`) : tone.muted(t) + tone.line(` ${i + 1}`);
  });
  const under = ranges.map((r) => (r.tab === open ? tone.brand("━".repeat(r.to - r.from + 1)) : tone.line("─".repeat(r.to - r.from + 1)))).join(tone.line("───"));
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
export function auditTab(markdown: string | undefined, width: number): string[] {
  if (!markdown) {
    // Before the audit: how it all goes, the same five steps as Claude Code's welcome.
    const out = ["", `  ${tone.brand(bold("How Agent Playground works"))}`, ""];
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
  tasks: Array<{ id: string; title: string; goal_ids: string[]; opening?: string; hidden_details?: string[]; success_criteria?: string[] }>;
  personas: Array<{ id: string; name: string; voice?: string }>;
  /** Which simulated user plays each task in its core pair (the same every round): task id → persona id. */
  played?: Record<string, string>;
  /** New pairs each round, on top of the core pairs. */
  freshPerRound?: number;
}

/** A tab's lines, and the line each selectable item is on (for the cursor and scrolling). */
export interface Listing {
  lines: string[];
  items: number[];
}

/** The cursor: a violet bar before the selected row. */
const cursor = (on: boolean) => (on ? tone.brand("▌") : " ");
/** An item's details, opened in place under it: a violet rule down their left edge, then a blank line. */
const nested = (detail: string[]) => [...detail.map((l) => `  ${tone.brand("│")} ${l}`), ""];
/** The width the details under an item get. */
export const detailWidth = (width: number) => width - 4;

/** Goals, the tasks by name with their result in the last round (✓ passed, ✗ failed, · not run) and who plays them, and the simulated users. */
export function planTab(plan: PlanSummary | undefined, lastResults: Record<string, boolean | undefined>, width: number, selected = -1, detail?: string[]): Listing {
  if (!plan) return { lines: ["", `  ${tone.muted("No plan yet. Claude Code writes it after")}`, `  ${tone.muted("reading your agent.")}`], items: [] };
  const w = width - 4;
  const lines: string[] = ["", `  ${tone.muted("GOALS")}`];
  // Each goal's name: its text up to the first full stop or colon. The panel names the goals; the plan holds their full text.
  plan.goals.forEach((g, i) => wrap(g.text.split(/(?<=\.)\s|:\s/)[0], w - 3, "   ").forEach((l, j) => lines.push(`  ${j ? "" : tone.brand(`${i + 1}  `)}${l}`)));
  lines.push("", `  ${tone.muted(`TASKS · ${plan.tasks.length}`)}${tone.line("   ↑↓ enter")}`);
  if (plan.played) lines.push(`  ${tone.line(`each round: each task with the user shown${plan.freshPerRound ? `, plus ${plan.freshPerRound} new task + user pairs` : ""}`)}`);
  const items: number[] = [];
  const goalNumbers = (t: PlanSummary["tasks"][number]) => t.goal_ids.map((g) => plan.goals.findIndex((x) => x.id === g) + 1).join(",");
  const numberWidth = Math.max(...plan.tasks.map((t) => goalNumbers(t).length));
  plan.tasks.forEach((t, i) => {
    const r = lastResults[t.id];
    const mark = r === true ? tone.pass("✓") : r === false ? tone.fail("✗") : tone.line("·");
    const who = plan.personas.find((p) => p.id === plan.played?.[t.id])?.name;
    const label = who ? (who.length > 18 ? `${who.slice(0, 17)}…` : who) : "";
    const numbers = goalNumbers(t);
    const goals = (label ? `${tone.muted(label.toLowerCase())}  ` : "") + " ".repeat(numberWidth - numbers.length) + tone.brand(numbers); // labels line up
    const room = w - 4 - visible(goals);
    const title = t.title.length > room ? `${t.title.slice(0, room - 1)}…` : t.title;
    items.push(lines.length);
    lines.push(` ${cursor(i === selected)}${mark} ${i === selected ? bold(title) : title}${" ".repeat(Math.max(1, w - 2 - title.length - visible(goals)))}${goals}`);
    if (i === selected && detail) lines.push(...nested(detail));
  });
  lines.push("", `  ${tone.muted(`SIMULATED USERS · ${plan.personas.length}`)}`);
  for (const p of plan.personas) lines.push(`  ${tone.yours("●")} ${bold(p.name)}${p.voice ? tone.muted(` · ${p.voice.slice(0, Math.max(0, w - p.name.length - 6))}`) : ""}`);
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
export function roundsTab(rounds: RoundSummary[], width: number, selected = -1, detail?: string[], names?: RoundNames): Listing {
  if (!rounds.length) {
    const text =
      "No round has started yet. On the playground computer, Claude Code first installs your agent, checks it can talk to it and runs one test; the NOW line above says which step. Round 1 shows here when it starts.";
    return { lines: ["", ...wrap(text, width - 4).map((l) => `  ${tone.muted(l)}`)], items: [] };
  }
  const w = width - 4;
  const lines: string[] = [""];
  const items: number[] = [];
  for (const r of [...rounds].reverse()) {
    const passed = r.pairs.filter((p) => p.pass === true).length;
    const failed = r.pairs.filter((p) => p.pass === false || p.status === "error").length;
    const running = r.pairs.filter((p) => p.status === "running").length;
    const waiting = r.pairs.filter((p) => !finished(p) && p.status !== "running").length;
    const done = r.pairs.filter(finished).length;
    lines.push(
      `  ${bold(`Round ${r.n}`)}${r.running ? tone.yours("  running") : ""}  ${tone.muted(`${done} of ${r.pairs.length} done`)}${" ".repeat(3)}${tone.muted("core")} ${bold(pct(r.core))}  ${tone.muted("new")} ${bold(pct(r.fresh))}`,
    );
    const counts = [passed && tone.pass(`${passed} passed`), failed && tone.fail(`${failed} failed`), running && tone.yours(`${running} running`), waiting && tone.muted(`${waiting} waiting`)].filter(
      Boolean,
    );
    lines.push(`  ${counts.join(tone.line(" · "))}`, "");
    // A table: result, task, simulated user, core or new. The picked row's reason shows under it; Enter opens the conversation.
    const userOf = (p: RoundPair) => names?.persona(p.persona_id) ?? p.persona_id;
    const userW = Math.min(20, Math.max(4, ...r.pairs.map((p) => userOf(p).length)));
    const taskW = Math.max(10, w - 3 - userW - 2 - 4 - 2);
    const fit = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t.padEnd(n));
    lines.push(`     ${tone.muted(fit("Task", taskW))}  ${tone.muted(fit("Simulated user", userW))}  ${tone.muted("Kind")}`);
    lines.push(`     ${tone.line("─".repeat(Math.max(10, w - 3)))}`);
    for (const p of r.pairs) {
      const on = items.length === selected;
      items.push(lines.length);
      const mark = p.pass === true ? tone.pass("✓") : p.pass === false || p.status === "error" ? tone.fail("✗") : p.status === "running" ? tone.yours("●") : tone.line("·");
      const task = fit(names?.task(p.task_id) ?? p.task_id, taskW);
      lines.push(` ${cursor(on)} ${mark} ${on ? bold(task) : task}  ${tone.muted(fit(userOf(p), userW))}  ${tone.muted(p.kind === "core" ? "core" : "new")}`);
      if (on && !detail && (p.pass === false || p.status === "error") && p.reason) for (const l of wrap(p.reason.split(/(?<=\.)\s/)[0], w - 6).slice(0, 3)) lines.push(`       ${tone.muted(l)}`);
      if (on && detail) lines.push(...nested(detail));
    }
    lines.push("");
  }
  if (items.length) lines.push(`  ${tone.line("↑↓ pick a test · enter shows its conversation under it")}`);
  return { lines, items };
}
