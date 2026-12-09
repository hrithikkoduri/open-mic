// The top of the Open Mic panel beside Claude Code in `open-mic`'s window (SPEC §5.10), always on screen: the
// playground and where it is, the step tracker, and YOUR MOVE, listing everything that is the user's to do now (or one
// quiet line saying what Claude Code is doing), then at most a progress bar, one number and the link. The view below it
// (audit, plan, rounds) is panel-tabs.ts. Pure, so the mock and the live panel are the same code.
import type { Activity } from "@open-mic/core";
import { animatedBox } from "./panel-box.ts";
import { bold, dim, tone, wrapPlain as wrap } from "./style.ts";

/** Runta: moving there, then installing the agent and its first test on the playground computer. */
export const STAGES = ["Audit", "Plan", "Keys", "Runta", "Rounds", "PR"] as const;
export type Stage = (typeof STAGES)[number];

/** One thing that is the user's to do: an open-mic command (Enter or a click opens it in place, panel-form.ts), a key, or words to say. */
export interface Todo {
  text: string;
  command?: string;
  /** A page to open: Enter or a click opens it in the browser; the address shows so it can be copied. */
  url?: string;
  /** Why it's fine, or why it's needed, in a muted line or two under the step. */
  why?: string;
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
  /** What is happening now and why (show_status, or a setup's checklist). */
  now?: Activity;
  /** The work runs on the playground computer: the window can be closed, and `open-mic` brings it back. */
  closable?: boolean;
}

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Shown once the run is on Runta: it needs nobody watching, and how to leave, come back and end it. */
export const ownNote = (): string[] => {
  const edge = tone.pass("┃");
  const line = (label: string, command: string, note: string) => `${edge} ${tone.muted(label.padEnd(11))}${bold(command.padEnd(13))}${tone.muted(note)}`;
  return [
    `${edge} ${bold("This runs on its own now.")} No need to stay.`,
    line("Log off", "open-mic logoff", "in the Commands tab"),
    line("Come back", "open-mic", "here: the same run"),
    line("End it all", "open-mic shutdown", "deletes the computers"),
  ];
};

/** NOW: what is happening and why, and a setup's steps so far (✓ done, a spinner on the current one), each with its reason. */
/** A soft band moving across the text, so the eye goes to it: a few dimmer letters travelling over the bold headline. */
function shimmer(text: string, tick: number): string {
  const at = tick % (text.length + 12);
  return [...text].map((c, i) => (Math.abs(i - at) <= 1 ? dim(c) : Math.abs(i - at) <= 3 ? c : bold(c))).join("");
}

/**
 * The same band on the step that is the user's to do now, in the live light's red. `from` and `of` carry it across the
 * step's wrapped lines as one run of text.
 */
function glint(line: string, tick: number, from: number, of: number): string {
  const at = tick % (of + 12);
  return [...line]
    .map((c, i) => {
      const d = Math.abs(from + i - at);
      return d <= 1 ? tone.yours(bold(c)) : d <= 3 ? c : bold(c);
    })
    .join("");
}

/**
 * NOW in a bright rounded box, its label and a spinner in the top border and a shimmer on the headline: what is happening
 * and why, and a setup's steps so far (✓ done, a spinner on the current one), each with its reason.
 */
function nowLines(now: Activity, inner: number, tick: number): string[] {
  const w = inner - 5;
  const spin = tone.brand(SPINNER[tick % SPINNER.length]);
  const body: string[] = [];
  for (const [i, l] of wrap(now.now, w).entries()) body.push(i === 0 ? shimmer(l, tick) : bold(l));
  if (now.why) for (const l of wrap(now.why, w)) body.push(tone.muted(l));
  for (const st of now.steps ?? []) {
    const mark = st.done ? tone.pass("✓") : spin;
    body.push(`${mark} ${st.done ? sentence(st.label) : bold(sentence(st.label))}`);
    if (st.why && !st.done) for (const l of wrap(st.why, w - 2)) body.push(`  ${tone.muted(l)}`);
  }
  return animatedBox(body, inner, ` ${spin} ${tone.brand(bold("NOW"))} `, tone.brand, tone.yours, tick);
}

export const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
export const padTo = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));

/** ●━━━●━━━●───○───○───○ : done in bright, now in red, next in grey, and the step's name. Glyphs every monospace font has. */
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
export function renderTop(view: PanelView, width: number, expanded?: Expanded, focused = true, tick = 0): { lines: string[]; todoRows: number[]; formRow?: number; watchRow?: number } {
  const inner = width - 4;
  const row = (s = "") => `  ${s}`;
  const lines: string[] = ["", row(padTo(bold(view.playground), inner - visible(view.headline)) + tone.muted(view.headline)), row(tracker(view.stage)), ""];
  const todoRows: number[] = [];
  let formRow: number | undefined;

  if (view.todo.length || expanded) {
    // YOUR MOVE in a red box (a bright segment travelling round it), like NOW; rows are counted to map clicks.
    const bw = inner - 5;
    const body: string[] = [];
    const todoAt: number[] = [];
    let formAt: number | undefined;
    const putForm = () => {
      if (!expanded || formAt !== undefined) return;
      body.push("");
      formAt = body.length;
      for (const l of expanded.lines) body.push(`   ${l}`);
      body.push("");
    };
    view.todo.forEach((t, i) => {
      todoAt.push(body.length);
      const open = expanded?.command === t.command;
      const command = t.command ? (open ? tone.yours("▾ open") : `${tone.yours("›")} ${bold(t.command)}`) : "";
      const textWidth = bw - 3 - (t.command ? t.command.length + 4 : 0);
      let from = 0;
      wrap(t.text, Math.max(16, textWidth)).forEach((l, j) => {
        // The first step is the one to act on now: a red glint runs along it, like the shimmer on NOW's headline.
        const text = open ? bold(l) : i === 0 ? glint(l, tick, from, t.text.length) : l;
        from += l.length + 1;
        const left = `${j ? "   " : tone.yours(`${i + 1}  `)}${text}`;
        body.push(j === 0 && command ? padTo(left, bw - visible(command)) + command : left);
      });
      if (t.url) for (let k = 0; k < t.url.length; k += bw - 3) body.push(`   ${tone.link(t.url.slice(k, k + bw - 3))}`); // whole, to copy
      if (t.why) for (const l of wrap(t.why, bw - 3)) body.push(`   ${tone.muted(l)}`);
      if (open) putForm();
    });
    putForm(); // its step is already gone from the list (done, or Runta not yet re-checked)
    if (expanded) body.push(tone.muted(expanded.hint));
    else if (view.todo.some((t) => t.url)) body.push(tone.muted(focused ? "enter opens the link in your browser · or click it" : "click a step · or ↑ back to here"));
    else if (view.todo.some((t) => t.command?.startsWith("open-mic "))) body.push(tone.muted(focused ? "enter opens the first · or click a step" : "click a step · or ↑ back to here"));
    const boxTop = lines.length;
    const box = animatedBox(body, inner, ` ${tone.yours(bold("YOUR MOVE"))} `, tone.yours, tone.brand, tick);
    lines.push(...box.map((l) => row(l)));
    for (const a of todoAt) todoRows.push(boxTop + 1 + a);
    if (formAt !== undefined) formRow = boxTop + 1 + formAt;
  } else {
    lines.push(row(`${tone.line("┃")} ${tone.muted("YOUR MOVE")}  ${tone.muted("nothing now")}`));
    if (!view.now) for (const l of wrap(view.waiting, inner - 2)) lines.push(row(`${tone.line("┃")} ${tone.muted(l)}`));
  }
  if (view.now) lines.push("", ...nowLines(view.now, inner, tick).map((l) => row(l)));
  if (view.closable) lines.push("", ...ownNote().map((l) => row(l)));
  lines.push("");

  if (view.progress) {
    const count = `${view.progress.done}/${view.progress.total}`;
    lines.push(row(`${tone.muted(view.progress.label.padEnd(7))}${bar(view.progress.done, view.progress.total, inner - 8 - count.length)} ${count}`));
  }
  if (view.metric) lines.push(row(`${tone.muted(view.metric.label.padEnd(7))}${bold(view.metric.value)}${view.metric.up ? ` ${tone.pass("▲")}` : ""}`));
  let watchRow: number | undefined;
  if (view.link) {
    watchRow = lines.length; // a click here opens it (the panel has the mouse, so the terminal can't)
    lines.push(row(`${tone.muted("Watch".padEnd(7))}${tone.link(new URL(view.link).host.split(".")[0].slice(0, Math.max(8, inner - 31)))}… ${tone.line("click or l opens it")}`));
  }
  if (view.progress || view.metric || view.link) lines.push("");
  return { lines, todoRows, formRow, watchRow };
}
