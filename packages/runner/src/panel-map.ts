// The map (SPEC §5.10): one labelled picture of where everything runs and how a run flows. Your laptop, then Runta's
// two computers (the playground computer Claude Code moves to, and the locked-down computer the agent runs on), then
// GitHub. Titles and the flow are red, borders off-white; the box Claude Code is in now has heavier lines and a dot. Pure: a width and where Claude Code is in, lines out.
import { bold, tone, wrapPlain as wrap } from "./style.ts";

type Paint = (s: string) => string;
const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));

const SINGLE = { tl: "┌", tr: "┐", bl: "└", br: "┘", h: "─", v: "│", out: "┬", into: "┴" };
const DOUBLE = { tl: "╔", tr: "╗", bl: "╚", br: "╝", h: "═", v: "║", out: "╤", into: "╧" };

/**
 * A box `width` columns wide with its title, in red, in the top edge. Body lines are already coloured; they are padded
 * to fit. An arrow that leaves through the bottom edge (`out`) or comes in through the top edge (`into`) cuts the
 * border at that column, in the arrows' red.
 */
function box(title: string, body: string[], width: number, paint: Paint, lines = SINGLE, cuts: { out?: number; into?: number } = {}): string[] {
  const label = ` ${title} `;
  const edge = (text: string, at: number | undefined, mark: string) =>
    at === undefined || text[at] !== lines.h ? paint(text) : paint(text.slice(0, at)) + tone.yours(mark) + paint(text.slice(at + 1));
  const rest = lines.h.repeat(Math.max(0, width - 3 - label.length)) + lines.tr;
  const offset = 2 + label.length; // where `rest` starts
  const top = paint(lines.tl + lines.h) + tone.yours(bold(label)) + edge(rest, cuts.into === undefined ? undefined : cuts.into - offset, lines.into);
  return [top, ...body.map((l) => `${paint(lines.v)} ${pad(l, width - 4)} ${paint(lines.v)}`), edge(lines.bl + lines.h.repeat(width - 2) + lines.br, cuts.out, lines.out)];
}

/** A row of text: its first line starts with `lead` (a number, a dot), later lines are indented under it. */
function row(lead: string, text: string, width: number): string[] {
  const indent = " ".repeat(visible(lead));
  return wrap(text, width - visible(lead)).map((l, i) => (i ? indent + l : lead + l));
}

/** An arrow between two boxes, with its step number and what it carries. */
// The flow is drawn in the live light's red: the arrows between the boxes, where they cut a border, and the numbers
// of the steps. An arrow leaves its box through the bottom edge, at this column.
const ARROW_AT = 8;
const arrow = (n: number, label: string): string[] => [" ".repeat(ARROW_AT) + tone.yours("▼") + " " + tone.yours(bold(String(n))) + " " + tone.muted(label)];

export type Where = "your laptop" | "the playground computer";

/** Narrower than this, the boxes can't hold their text. */
export const MAP_MIN_WIDTH = 54;

export function flowMap(width: number, where: Where, target = 0.9): string[] {
  const W = Math.min(width - 4, 78);
  const inner = W - 4; // text room inside a box
  const here = (on: boolean) => (on ? tone.yours("● ") : tone.line("○ "));
  const step = (n: number) => tone.yours(bold(`${n} `));
  const plain = "  ";
  // Borders are off-white (the terminal's own text colour); the box Claude Code is in has heavier lines and the dot.
  const quiet: Paint = (s) => s;
  const lit = (on: boolean): Paint => (on ? tone.brand : quiet);
  const onLaptop = where === "your laptop";

  const laptop = box(
    "YOUR LAPTOP",
    [
      ...row(here(onLaptop), onLaptop ? bold("Claude Code is here, beside this panel") : "Claude Code started here; this panel stays", inner),
      ...row(step(1), "Audit: reads your agent for leaked keys, outside hosts, risky tools", inner),
      ...row(step(2), "Plan: goals, tasks and simulated users. You confirm it in this panel", inner),
      ...row(step(3), "Sign in to Runta and add your LLM key, here in the panel", inner),
    ],
    W,
    lit(onLaptop),
    SINGLE,
    { out: ARROW_AT },
  );

  const R = W - 4; // boxes inside the Runta frame
  const rin = R - 4;
  // Between the two computers: a test goes down, what was said comes back up. Each arrow cuts the edge it leaves by.
  const [down, up] = R >= 70 ? ["each test: one conversation", "every message, for the judge"] : ["a test conversation", "what was said"];
  const DOWN_AT = 6;
  const upAt = R - 4 - (2 + up.length);
  const playground = box(
    "PLAYGROUND COMPUTER",
    [
      ...row(here(!onLaptop), onLaptop ? "Claude Code moves here and runs the rounds" : bold("Claude Code is here, running the rounds"), rin),
      ...row(plain, "Simulated users talk to your agent; a judge grades every conversation", rin),
      ...row(plain, "No need to stay: log off, and open-mic brings you back to the same run", rin),
      ...row(plain, 'It holds no keys, so Claude Code may run commands here without asking. That is the "Bypass Permissions" question: say yes', rin),
    ],
    R,
    lit(!onLaptop),
    SINGLE,
    { out: DOWN_AT },
  );
  const agent = box(
    "AGENT COMPUTER · locked down",
    [
      ...row(plain, "Your agent, installed from this repo, with Claude Code's fixes after each round", rin),
      ...row(plain, "Fake services answer its calls to outside services", rin),
      ...row(plain, "It reaches only its LLM. Runta adds your key on the way out, so the key is never on this computer", rin),
    ],
    R,
    quiet,
    SINGLE,
    { into: upAt },
  );
  const between = [pad(" ".repeat(DOWN_AT) + tone.yours("▼") + " " + tone.muted(down), upAt) + tone.yours("▲") + " " + tone.muted(up)];
  const runta = box("RUNTA", [...playground, ...between, ...agent], W, quiet, DOUBLE, { out: ARROW_AT });

  const github = box("GITHUB", row(plain, "A pull request from your account: the fixes, and a report of every round", inner), W, quiet);

  const round = `every task is one conversation → the judge grades it → Claude Code fixes what failed → commits → the next round, until ${Math.round(target * 100)}% pass or the budget ends`;
  return [
    "",
    `  ${tone.brand(bold("How Open Mic runs"))}`,
    "",
    ...[...laptop, ...arrow(4, "Claude Code moves, with this conversation"), ...runta, ...arrow(5, "the fixes and a report"), ...github].map((l) => `  ${l}`),
    "",
    ...wrap(round, W - 9).map((l, i) => `  ${i ? " ".repeat(9) : `${bold("A round")}  `}${l.split("→").map(tone.muted).join(tone.yours("→"))}`),
    "",
    ...wrap(
      "Needs: a free Runta account ($50 in credits) at step 3, and for the pull request gh signed in on this laptop (optional). Nothing is spent until you confirm the plan and its budget.",
      W,
    ).map((l) => `  ${tone.muted(l)}`),
  ];
}
