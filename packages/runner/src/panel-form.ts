// The inline form under YOUR MOVE in the open-mic panel (SPEC §5.10). A step (sign in, a key) opens in place, right under its
// line: what the key is for, where to make it, how it's kept, then a hidden field. Enter checks the key with its
// provider and saves it; the form shows what it saved for a moment, then closes. Claude Code's pane stays as it is.
// Drawing is pure; panel-app.ts routes keys and clicks here while the form is open.
import { cleanPasted } from "./hidden-input.ts";
import type { FormStep } from "./key-flows.ts";
import { bold, tone, wrapPlain } from "./style.ts";

export interface Form {
  /** The YOUR MOVE command it opened from: "open-mic login". */
  command: string;
  steps: FormStep[];
  at: number;
  value: string;
  /** What it's waiting on: "Checking with Runta…". */
  busy?: string;
  error?: string;
  opened: boolean;
  /** What each finished step saved, and what its check noticed. */
  done: string[];
  notes: string[];
  /** Set once every step is done: when it closes. */
  closesAt?: number;
}

export const newForm = (command: string, steps: FormStep[], busy?: string): Form => ({ command, steps, at: 0, value: "", busy, opened: false, done: [], notes: [] });

/** Typed or pasted text into the field; says when Enter or Esc asks for more. Ctrl-U clears it. */
export function typeInto(f: Form, data: string): "submit" | "cancel" | undefined {
  if (data === "\x1b" || data === "\u0003") return "cancel";
  if (/^\x1b\[(?!20[01]~)/.test(data)) return undefined; // arrows and other keys
  for (const ch of data.replace(/\x1b\[20[01]~/g, "")) {
    if (ch === "\r" || ch === "\n") return "submit";
    if (ch === "\x7f" || ch === "\b") f.value = f.value.slice(0, -1);
    else if (ch === "\x15") f.value = "";
    else if (ch >= " ") f.value += ch;
  }
  f.error = undefined;
  return undefined;
}

/** Enter: an empty field opens the page where the key is made; a key is checked, then saved. True once every step is done. */
export async function submit(f: Form, redraw: () => void, openPage: (url: string) => boolean): Promise<boolean> {
  const step = f.steps[f.at];
  const value = cleanPasted(f.value);
  if (!step || f.busy) return false;
  if (!value) {
    if (step.page) f.opened = openPage(step.page);
    return false;
  }
  f.busy = step.checking;
  f.error = undefined;
  redraw();
  try {
    const c = await step.check(value);
    if (c.refused) {
      f.error = c.refused;
      return false;
    }
    f.busy = "Saving to your Runta account…";
    redraw();
    f.done.push(await step.save(value));
    f.notes.push(...(c.notes ?? []));
    f.at++;
    f.opened = false;
    return f.at >= f.steps.length;
  } catch (err) {
    f.error = `Nothing was saved: ${(err as Error).message}`;
    return false;
  } finally {
    f.value = "";
    f.busy = undefined;
  }
}

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const MARKS = ["①", "②", "③", "④"];

/**
 * The form's lines at `width` (the space inside the YOUR MOVE card), the line whose click opens the key page, and the
 * hint for the card's last line. `more` says whether YOUR MOVE still has a step after this form's.
 */
export function renderForm(f: Form, width: number, now: number, more: boolean): { lines: string[]; pageRow?: number; hint: string } {
  const lines: string[] = [];
  const muted = (text: string, first = "", rest = first) => wrapPlain(text, width - first.length).map((l, i) => `${i ? rest : first}${tone.muted(l)}`);
  for (const d of f.done) lines.push(`${tone.pass("✓")} ${d}`);
  if (f.closesAt) {
    for (const n of f.notes) lines.push(...wrapPlain(n, width - 2).map((l, i) => `${i ? "  " : `${tone.yours("!")} `}${l}`));
    lines.push(
      tone.muted(f.notes.length ? "Tell Claude Code what's above: it fixes the config." : more ? "Next: the other step in YOUR MOVE (enter opens it)." : "All set. Tell Claude Code it's done."),
    );
    return { lines, hint: "any key closes this" };
  }

  const step = f.steps[f.at];
  if (!step) {
    if (f.busy) lines.push(`${tone.brand(SPINNER[Math.floor(now / 100) % SPINNER.length])} ${tone.muted(f.busy)}`);
    if (f.error) lines.push(...wrapPlain(f.error, width - 2).map((l, i) => `${i ? "  " : `${tone.fail("✗")} `}${l}`));
    return { lines, hint: "esc closes" };
  }
  if (f.done.length) lines.push("");
  const which = f.steps.length > 1 ? tone.muted(`  ${f.at + 1} of ${f.steps.length}`) : "";
  wrapPlain(step.title, width - 8).forEach((l, i, all) => lines.push(bold(l) + (i === all.length - 1 ? which : "")));
  lines.push("");
  let pageRow: number | undefined;
  const labelWidth = Math.max(...step.steps.map((s) => s.label.length));
  step.steps.forEach((s, i) => {
    if (s.link) pageRow = lines.length;
    const indent = " ".repeat(labelWidth + 4);
    const detail = s.link ? [`${tone.link(s.detail)} ${tone.line("↗")}`] : wrapPlain(s.detail, width - indent.length);
    detail.forEach((d, j) => lines.push(j ? `${indent}${d}` : `${tone.yours(MARKS[i])} ${bold(s.label.padEnd(labelWidth))}  ${d}`));
    if (s.note) lines.push(...muted(s.note, indent));
  });
  lines.push("");
  lines.push(tone.muted("How it's kept"));
  for (const k of step.kept) lines.push(...muted(k, "· ", "  "));
  lines.push("");

  const label = `${tone.yours("›")} ${bold(step.input)}  `;
  const room = Math.max(8, width - step.input.length - 6);
  if (f.busy) lines.push(`${label}${tone.brand(SPINNER[Math.floor(now / 100) % SPINNER.length])} ${tone.muted(f.busy)}`);
  else {
    const typed = f.value.length ? tone.brand("•".repeat(Math.min(f.value.length, room - 1))) : "";
    const empty = f.value.length ? "" : tone.line(f.opened ? "paste the key here" : step.page ? "paste here, or enter opens the page" : "paste the key here");
    lines.push(`${label}${typed}${tone.yours("▌")}${empty}`);
  }
  if (f.error) lines.push(...wrapPlain(f.error, width - 2).map((l, i) => `${i ? "  " : `${tone.fail("✗")} `}${l}`));
  return { lines, pageRow, hint: f.busy ? "checking…" : "enter checks · esc cancels · ctrl-u clears" };
}
