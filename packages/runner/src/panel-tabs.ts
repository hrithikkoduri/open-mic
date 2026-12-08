// The apl panel's tabs beyond Now (SPEC §5.10): Audit (audit.md, readable), Plan (goals, tasks with their last result,
// simulated customers) and Rounds (each round's pass rates and failures). Pure renderers, like panel.ts.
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

/** Inline markdown: **bold** in bold, `code` and file:line in the link colour. */
const inline = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, (_, t) => bold(t)).replace(/`([^`]+)`/g, (_, t) => tone.link(t));

/** audit.md, readable in the panel: headings, bullets and numbered items wrapped to the width. */
export function auditTab(markdown: string | undefined, width: number): string[] {
  if (!markdown) return ["", `  ${tone.muted("No audit yet. In Claude Code, say")}`, `  ${tone.muted('"audit my agent in agent playground".')}`];
  const w = width - 4;
  const out: string[] = [""];
  for (const raw of markdown.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      if (out.at(-1) !== "") out.push("");
    } else if (/^#{1,3}\s/.test(line)) out.push(`  ${tone.brand(bold(line.replace(/^#+\s*/, "")))}`);
    else if (/^\s*[-*]\s/.test(line)) wrap(line.replace(/^\s*[-*]\s/, ""), w - 2, "  ").forEach((l, i) => out.push(`  ${i ? "" : tone.muted("• ")}${inline(l)}`));
    else if (/^\s*\d+\.\s/.test(line)) {
      const [, n, rest] = /^\s*(\d+)\.\s(.*)$/.exec(line)!;
      wrap(rest, w - 3, "   ").forEach((l, i) => out.push(`  ${i ? "" : tone.muted(`${n}. `)}${inline(l)}`));
    } else wrap(line, w).forEach((l) => out.push(`  ${inline(l)}`));
  }
  return out;
}

export interface PlanSummary {
  goals: Array<{ id: string; text: string }>;
  tasks: Array<{ id: string; title: string; goal_ids: string[]; opening?: string; hidden_details?: string[]; success_criteria?: string[] }>;
  personas: Array<{ id: string; name: string; voice?: string }>;
}

/** A tab's lines, and the line each selectable item is on (for the cursor and scrolling). */
export interface Listing {
  lines: string[];
  items: number[];
}

/** The cursor: a violet bar before the selected row. */
const cursor = (on: boolean) => (on ? tone.brand("▌") : " ");

/** Goals, the tasks by name with their result in the last round (✓ passed, ✗ failed, · not run), and the customers. */
export function planTab(plan: PlanSummary | undefined, lastResults: Record<string, boolean | undefined>, width: number, selected = -1): Listing {
  if (!plan) return { lines: ["", `  ${tone.muted("No plan yet. Claude Code writes it after")}`, `  ${tone.muted("reading your agent.")}`], items: [] };
  const w = width - 4;
  const lines: string[] = ["", `  ${tone.muted("GOALS")}`];
  // Each goal's name: its text up to the first full stop or colon. The panel names the goals; the plan holds their full text.
  plan.goals.forEach((g, i) => wrap(g.text.split(/(?<=\.)\s|:\s/)[0], w - 3, "   ").forEach((l, j) => lines.push(`  ${j ? "" : tone.brand(`${i + 1}  `)}${l}`)));
  lines.push("", `  ${tone.muted(`TASKS · ${plan.tasks.length}`)}${tone.line("   ↑↓ enter")}`);
  const items: number[] = [];
  plan.tasks.forEach((t, i) => {
    const r = lastResults[t.id];
    const mark = r === true ? tone.pass("✓") : r === false ? tone.fail("✗") : tone.line("·");
    const goals = tone.brand(t.goal_ids.map((g) => plan.goals.findIndex((x) => x.id === g) + 1).join(","));
    const room = w - 4 - visible(goals);
    const title = t.title.length > room ? `${t.title.slice(0, room - 1)}…` : t.title;
    items.push(lines.length);
    lines.push(` ${cursor(i === selected)}${mark} ${i === selected ? bold(title) : title}${" ".repeat(Math.max(1, w - 2 - title.length - visible(goals)))}${goals}`);
  });
  lines.push("", `  ${tone.muted(`CUSTOMERS · ${plan.personas.length}`)}`);
  for (const p of plan.personas) lines.push(`  ${tone.yours("●")} ${bold(p.name)}${p.voice ? tone.muted(` · ${p.voice.slice(0, Math.max(0, w - p.name.length - 6))}`) : ""}`);
  return { lines, items };
}

export interface RoundFailure {
  task_id: string;
  persona_id: string;
  reason: string;
}

export interface RoundSummary {
  n: number;
  running: boolean;
  core?: number;
  fresh?: number;
  failures: RoundFailure[];
}

const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);

/** Each round, newest first: its pass rates, then its failures, each one selectable. */
export function roundsTab(rounds: RoundSummary[], width: number, selected = -1): Listing {
  if (!rounds.length) return { lines: ["", `  ${tone.muted("No rounds yet. They start after the hand-off")}`, `  ${tone.muted("to the playground computer.")}`], items: [] };
  const w = width - 4;
  const lines: string[] = [""];
  const items: number[] = [];
  for (const r of [...rounds].reverse()) {
    lines.push(`  ${bold(`Round ${r.n}`)}${r.running ? tone.yours("  running") : ""}${" ".repeat(4)}${tone.muted("core")} ${bold(pct(r.core))}   ${tone.muted("new")} ${bold(pct(r.fresh))}`);
    for (const f of r.failures) {
      const on = items.length === selected;
      items.push(lines.length);
      wrap(f.reason, w - 3, "   ").forEach((l, i) => lines.push(` ${cursor(on)}${i ? "  " : tone.fail("✗ ")}${on ? bold(l.trimStart()) : l.trimStart()}`));
    }
    lines.push("");
  }
  if (items.length) lines.push(`  ${tone.line("↑↓ pick a failure · enter opens the conversation")}`);
  return { lines, items };
}
