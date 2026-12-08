// The Agent Playground panel beside Claude Code in `apl`'s window (SPEC §5.10): what matters now, and nothing else.
// Always: the step tracker, the user's move as a card, and at most a progress bar and one number. On [?]: where Claude
// Code runs, the last round's failures and the link. It draws only its own pane's inside (tmux draws the window's header
// and borders), and it is a pure function of a view, so the mock and the live panel are the same code.
import { bold, dim, tone } from "./style.ts";

export const STAGES = ["Audit", "Plan", "Keys", "Agent computer", "Rounds", "PR"] as const;
export type Stage = (typeof STAGES)[number];

export interface PanelView {
  playground: string;
  stage: Stage;
  /** Right of the playground's name: "Round 2 of 4". */
  headline: string;
  /** The user's move: theirs (a command, which Enter runs in the panel, or a key), or nothing while Claude Code works. */
  move: { yours: true; text: string; command?: string } | { yours: false; text: string };
  progress?: { label: string; done: number; total: number };
  /** The one number that matters now: "Pass rate 42% → 70%". */
  metric?: { label: string; value: string; up?: boolean };
  where: "your laptop" | "the playground computer";
  /** Shown on [?]. */
  failures?: string[];
  link?: string;
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const padTo = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));

/** Plain text in lines of at most `width` characters. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** ●━━━●━━━●───○───○───○ : done in violet, now in amber, next in grey. Glyphs every monospace font has. */
function tracker(stage: Stage): string {
  const at = STAGES.indexOf(stage);
  return STAGES.map((_, i) => (i < at ? tone.brand("●") : i === at ? tone.yours(bold("●")) : tone.line("○")) + (i < STAGES.length - 1 ? (i < at ? tone.brand("━━━") : tone.line("───")) : "")).join("");
}

function bar(done: number, total: number, width: number): string {
  const full = total ? Math.round((done / total) * width) : 0;
  return tone.brand("━".repeat(full)) + tone.line("─".repeat(width - full));
}

export function renderPanel(view: PanelView, { width = 44, details = false }: { width?: number; details?: boolean } = {}): string[] {
  const inner = width - 4; // two spaces each side
  const row = (s = "") => `  ${s}`;
  const out: string[] = [""];

  // The playground and where it is
  out.push(row(padTo(bold(view.playground), inner - visible(view.headline)) + tone.muted(view.headline)));
  out.push("", row(tracker(view.stage)), row(`${tone.muted(`step ${STAGES.indexOf(view.stage) + 1} of ${STAGES.length} · `)}${view.stage}`), "");

  // Your move: a card with a coloured edge when it's yours
  const edge = view.move.yours ? tone.yours("┃") : tone.line("┃");
  out.push(row(`${edge} ${view.move.yours ? tone.yours(bold("YOUR MOVE")) : tone.muted("YOUR MOVE")}`));
  for (const l of wrap(view.move.text, inner - 4)) out.push(row(`${edge} ${view.move.yours ? l : tone.muted(l)}`));
  if (view.move.yours && view.move.command) {
    const runs = view.move.command.startsWith("apl ") ? tone.muted("   enter runs it here") : "";
    out.push(row(edge), row(`${edge} ${tone.yours("›")} ${bold(view.move.command)}${runs}`));
  }
  out.push("");

  // At most a progress bar and one number
  if (view.progress) {
    const count = `${view.progress.done}/${view.progress.total}`;
    out.push(row(`${tone.muted(view.progress.label.padEnd(7))}${bar(view.progress.done, view.progress.total, inner - 8 - count.length)} ${count}`));
  }
  if (view.metric) out.push(row(`${tone.muted(view.metric.label.padEnd(7))}${bold(view.metric.value)}${view.metric.up ? ` ${tone.pass("▲")}` : ""}`));
  if (view.progress || view.metric) out.push("");

  if (details) {
    out.push(row(tone.line("─".repeat(inner))), "");
    out.push(row(`${tone.muted("Claude Code is on".padEnd(18))}${view.where}`));
    if (view.link) out.push(row(`${tone.muted("Watch or share".padEnd(18))}${tone.link(new URL(view.link).host)}`));
    if (view.failures?.length) {
      out.push("", row(tone.muted("Last round's failures")));
      for (const f of view.failures) wrap(f, inner - 2).forEach((l, i) => out.push(row(`${i ? " " : tone.fail("✗")} ${l}`)));
    }
    out.push("");
  }
  return out;
}

/** The key hints under the panel. */
export const panelKeys = (view: PanelView, details: boolean) =>
  [["?", details ? "less" : "details"], ...(view.link ? [["l", "link"]] : []), ...(view.move.yours && view.move.command?.startsWith("apl ") ? [["enter", "run"]] : [])]
    .map(([k, d]) => `${bold(k)} ${dim(d)}`)
    .join(tone.line("  ·  "));
