// The top of the Agent Playground panel beside Claude Code in `apl`'s window (SPEC §5.10), always on screen: the
// playground and where it is, the step tracker, and YOUR MOVE, listing everything that is the user's to do now (or one
// quiet line saying what Claude Code is doing), then at most a progress bar, one number and the link. The view below it
// (audit, plan, rounds) is panel-tabs.ts. Pure, so the mock and the live panel are the same code.
import { bold, tone, wrapPlain as wrap } from "./style.ts";

export const STAGES = ["Audit", "Plan", "Keys", "Agent computer", "Rounds", "PR"] as const;
export type Stage = (typeof STAGES)[number];

/** One thing that is the user's to do: an apl command (Enter or a click opens it in place, panel-form.ts), a key, or words to say. */
export interface Todo {
  text: string;
  command?: string;
}

export interface PanelView {
  playground: string;
  stage: Stage;
  /** Right of the playground's name: "round 2 of 4". */
  headline: string;
  /** Everything that is the user's to do now, in order; empty when nothing is. */
  todo: Todo[];
  /** What Claude Code is doing, shown when nothing is the user's. */
  waiting: string;
  progress?: { label: string; done: number; total: number };
  /** The one number that matters now: "Pass 42% → 70%". */
  metric?: { label: string; value: string; up?: boolean };
  where: "your laptop" | "the playground computer";
  link?: string;
}

export const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
export const padTo = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));

/** ●━━━●━━━●───○───○───○ : done in violet, now in amber, next in grey, and the step's name. Glyphs every monospace font has. */
function tracker(stage: Stage): string {
  const at = STAGES.indexOf(stage);
  const dots = STAGES.map(
    (_, i) => (i < at ? tone.brand("●") : i === at ? tone.yours(bold("●")) : tone.line("○")) + (i < STAGES.length - 1 ? (i < at ? tone.brand("━━━") : tone.line("───")) : ""),
  ).join("");
  return `${dots}   ${bold(stage)} ${tone.muted(`${at + 1}/${STAGES.length}`)}`;
}

function bar(done: number, total: number, width: number): string {
  const full = total ? Math.round((done / total) * width) : 0;
  return tone.brand("━".repeat(full)) + tone.line("─".repeat(width - full));
}

/** A YOUR MOVE step opened in place (panel-form.ts): its lines go right under the step's own line. */
export interface Expanded {
  command: string;
  lines: string[];
  hint: string;
}

/**
 * The top lines, the line each YOUR MOVE step is on (a click on it runs it), and where an opened step's lines start.
 * `focused`: Enter opens YOUR MOVE's first step (false while the user picks a task below with ↑↓).
 */
export function renderTop(view: PanelView, width: number, expanded?: Expanded, focused = true): { lines: string[]; todoRows: number[]; formRow?: number } {
  const inner = width - 4;
  const row = (s = "") => `  ${s}`;
  const lines: string[] = ["", row(padTo(bold(view.playground), inner - visible(view.headline)) + tone.muted(view.headline)), row(tracker(view.stage)), ""];
  const todoRows: number[] = [];
  let formRow: number | undefined;
  const edge = tone.yours("┃");
  const putForm = () => {
    if (!expanded || formRow !== undefined) return;
    lines.push(row(edge));
    formRow = lines.length;
    for (const l of expanded.lines) lines.push(row(`${edge}    ${l}`));
    lines.push(row(edge));
  };

  if (view.todo.length || expanded) {
    lines.push(row(`${edge} ${tone.yours(bold("YOUR MOVE"))}`));
    view.todo.forEach((t, i) => {
      todoRows.push(lines.length);
      const open = expanded?.command === t.command;
      const command = t.command ? (open ? tone.yours("▾ open") : `${tone.yours("›")} ${bold(t.command)}`) : "";
      const textWidth = inner - 6 - (t.command ? t.command.length + 4 : 0);
      wrap(t.text, Math.max(16, textWidth)).forEach((l, j) => {
        const left = `${edge} ${j ? "   " : tone.yours(`${i + 1}  `)}${open ? bold(l) : l}`;
        lines.push(row(j === 0 && command ? padTo(left, inner - visible(command)) + command : left));
      });
      if (open) putForm();
    });
    putForm(); // its step is already gone from the list (done, or Runta not yet re-checked)
    if (expanded) lines.push(row(`${edge} ${tone.muted(expanded.hint)}`));
    else if (view.todo.some((t) => t.command?.startsWith("apl "))) lines.push(row(`${edge} ${tone.muted(focused ? "enter opens the first · or click a step" : "click a step · or ↑ back to here")}`));
  } else {
    lines.push(row(`${tone.line("┃")} ${tone.muted("YOUR MOVE")}  ${tone.muted("nothing now")}`));
    for (const l of wrap(view.waiting, inner - 2)) lines.push(row(`${tone.line("┃")} ${tone.muted(l)}`));
  }
  lines.push("");

  if (view.progress) {
    const count = `${view.progress.done}/${view.progress.total}`;
    lines.push(row(`${tone.muted(view.progress.label.padEnd(7))}${bar(view.progress.done, view.progress.total, inner - 8 - count.length)} ${count}`));
  }
  if (view.metric) lines.push(row(`${tone.muted(view.metric.label.padEnd(7))}${bold(view.metric.value)}${view.metric.up ? ` ${tone.pass("▲")}` : ""}`));
  if (view.link) lines.push(row(`${tone.muted("Watch".padEnd(7))}${tone.link(new URL(view.link).host)}  ${tone.line("l opens it")}`));
  if (view.progress || view.metric || view.link) lines.push("");
  return { lines, todoRows, formRow };
}
