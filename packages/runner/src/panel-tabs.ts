// The apl panel's tabs beyond Now (SPEC §5.10): Audit (audit.md, readable), Plan (goals, tasks with their last result,
// simulated customers) and Rounds (each round's pass rates and failures). Pure renderers, like panel.ts.
import { bold, tone } from "./style.ts";

export const TABS = ["Now", "Audit", "Plan", "Rounds"] as const;
export type Tab = (typeof TABS)[number];

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;

/** The tab bar: the open tab in bold violet, the others grey; a rule under it. */
export function tabBar(open: Tab, width: number): string[] {
  const tabs = TABS.map((t, i) => (t === open ? tone.brand(bold(t)) : tone.muted(`${t}`)) + tone.line(` ${i + 1}`)).join("   ");
  return ["", `  ${tabs}`, `  ${tone.line("─".repeat(Math.max(0, width - 4)))}`];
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
  tasks: Array<{ id: string; title: string; goal_ids: string[] }>;
  personas: Array<{ id: string; name: string }>;
}

/** Goals, the tasks by name with their result in the last round (✓ passed, ✗ failed, · not run), and the customers. */
export function planTab(plan: PlanSummary | undefined, lastResults: Record<string, boolean | undefined>, width: number): string[] {
  if (!plan) return ["", `  ${tone.muted("No plan yet. Claude Code writes it after")}`, `  ${tone.muted("reading your agent.")}`];
  const w = width - 4;
  const out: string[] = ["", `  ${tone.muted("GOALS")}`];
  plan.goals.forEach((g, i) => wrap(g.text, w - 3, "   ").forEach((l, j) => out.push(`  ${j ? "" : tone.brand(`${i + 1}  `)}${l}`)));
  out.push("", `  ${tone.muted(`TASKS · ${plan.tasks.length}`)}`);
  for (const t of plan.tasks) {
    const r = lastResults[t.id];
    const mark = r === true ? tone.pass("✓") : r === false ? tone.fail("✗") : tone.line("·");
    const goals = tone.line(t.goal_ids.map((g) => plan.goals.findIndex((x) => x.id === g) + 1).join(","));
    const title = t.title.length > w - 6 - visible(goals) ? `${t.title.slice(0, w - 7 - visible(goals))}…` : t.title;
    out.push(`  ${mark} ${title}${" ".repeat(Math.max(1, w - 2 - title.length - visible(goals)))}${goals}`);
  }
  out.push("", `  ${tone.muted(`CUSTOMERS · ${plan.personas.length}`)}`);
  for (const p of plan.personas) out.push(`  ${tone.muted("•")} ${p.name}`);
  return out;
}

export interface RoundSummary {
  n: number;
  running: boolean;
  core?: number;
  fresh?: number;
  failures: string[];
}

const pct = (r?: number) => (r === undefined ? "–" : `${Math.round(r * 100)}%`);

/** Each round: its pass rates, then its failures, one line each. */
export function roundsTab(rounds: RoundSummary[], width: number): string[] {
  if (!rounds.length) return ["", `  ${tone.muted("No rounds yet. They start after the hand-off")}`, `  ${tone.muted("to the playground computer.")}`];
  const w = width - 4;
  const out: string[] = [""];
  for (const r of [...rounds].reverse()) {
    out.push(`  ${bold(`Round ${r.n}`)}${r.running ? tone.yours("  running") : ""}${" ".repeat(4)}${tone.muted("core")} ${bold(pct(r.core))}   ${tone.muted("new")} ${bold(pct(r.fresh))}`);
    for (const f of r.failures) wrap(f, w - 2, "  ").forEach((l, i) => out.push(`  ${i ? "" : tone.fail("✗ ")}${l}`));
    out.push("");
  }
  return out;
}
