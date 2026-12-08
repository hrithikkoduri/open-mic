// The Agent Playground panel beside Claude Code in `apl`'s terminal window: what matters now, and nothing else (SPEC §5.10).
// Always: the playground, where it is, the user's move, and one number. On [?]: the journey, where Claude Code runs,
// the last round's failures and the link. A pure function of a view, so the same code draws the mock and the live panel.
import { bold, cyan, dim, green, red, yellow } from "./style.ts";

export const STAGES = ["Audit", "Plan", "Keys", "Agent computer", "Rounds", "PR"] as const;
export type Stage = (typeof STAGES)[number];

export interface PanelView {
  playground: string;
  stage: Stage;
  /** One line under the name: "Rounds · 2 of 4". */
  headline: string;
  /** The user's move: theirs (with the command to run, which Enter runs in the panel, or the key to press), or nothing while Claude Code works. */
  move: { yours: true; text: string; command?: string } | { yours: false; text: string };
  /** The one number that matters at this stage, if any. */
  number?: { label: string; value: string };
  where: "your laptop" | "the playground computer";
  /** Shown on [?]. */
  failures?: string[];
  link?: string;
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;

/** Breaks plain text into lines of at most `width` visible characters. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && visible(line) + 1 + visible(word) > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

export function renderPanel(view: PanelView, { width = 38, details = false }: { width?: number; details?: boolean } = {}): string[] {
  const w = width - 4; // two spaces of margin each side
  const out: string[] = ["", `  ${bold(view.playground)}`, `  ${dim(view.headline)}`, ""];

  out.push(`  ${view.move.yours ? yellow(bold("Your move")) : dim("Your move")}`);
  for (const l of wrap(view.move.text, w)) out.push(`  ${view.move.yours ? l : dim(l)}`);
  if (view.move.yours && view.move.command) out.push("", `  ${cyan("›")} ${cyan(bold(view.move.command))}${view.move.command.startsWith("apl ") ? dim("   Enter runs it here") : ""}`);
  out.push("");

  if (view.number) out.push(`  ${dim(view.number.label)}  ${bold(view.number.value)}`, "");

  if (details) {
    const at = STAGES.indexOf(view.stage);
    out.push(`  ${dim("Steps")}`);
    STAGES.forEach((s, i) => out.push(`  ${i < at ? green("✓") : i === at ? cyan("●") : dim("○")} ${i === at ? bold(s) : i < at ? s : dim(s)}`));
    out.push("", `  ${dim("Claude Code is on")}`, `  ${view.where}`);
    if (view.failures?.length) {
      out.push("", `  ${dim("Last round's failures")}`);
      for (const f of view.failures) wrap(f, w - 2).forEach((l, i) => out.push(`  ${i ? "  " : red("✗") + " "}${l}`));
    }
    if (view.link) out.push("", `  ${dim("Watch or share")}`, `  ${cyan(new URL(view.link).host)}  ${dim("[l] opens it")}`);
    out.push("");
  }

  out.push(`  ${dim(details ? "[?] less" : "[?] details")}${view.link ? dim("   [l] link") : ""}`);
  return out;
}
