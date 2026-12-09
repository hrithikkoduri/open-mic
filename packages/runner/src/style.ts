// Terminal styling for open-mic: colour only on a real terminal (or with FORCE_COLOR), and never when NO_COLOR is set.
import { homedir } from "node:os";

const on = (Boolean(process.stdout.isTTY) || Boolean(process.env.FORCE_COLOR)) && !process.env.NO_COLOR;
/** Each style closes only itself (22 bold/dim, 39 colour), so styles nest: bold text inside the header bar keeps its background. */
const paint = (code: number, close: number) => (s: string) => (on ? `\x1b[${code}m${s}\x1b[${close}m` : s);

export const bold = paint(1, 22);
export const dim = paint(2, 22);
export const green = paint(32, 39);
export const red = paint(31, 39);
export const yellow = paint(33, 39);

export const cyan = paint(36, 39);

/**
 * The open-mic window's palette, in the 256-colour set (macOS Terminal has no 24-bit colour). Text stays the terminal's own
 * colour; only accents are coloured, so light and dark terminals both read well.
 */
const c256 = (n: number) => (s: string) => (on ? `\x1b[38;5;${n}m${s}\x1b[39m` : s);
const bg256 = (n: number) => (s: string) => (on ? `\x1b[48;5;${n}m${s}\x1b[49m` : s);
export const tone = {
  brand: paint(1, 22), // bright, in the terminal's own colour (Open Mic is off-white): steps done, what is happening now, the cursor
  yours: c256(203), // the live light's red: the user's move, and whatever else needs their eye
  pass: c256(114),
  fail: c256(203),
  link: c256(117),
  muted: c256(245),
  line: c256(240), // borders and rules
  headerBg: bg256(236),
};
export const isColour = on;
/** A link or a command to copy: cyan, underlined when colour is on. */
export const link = (s: string) => (on ? `\x1b[4;36m${s}\x1b[24;39m` : s);
/** The "OPEN MIC" badge: black on off-white. */
export const badge = (s: string) => (on ? `\x1b[1;38;5;16;48;5;255m ${s} \x1b[22;39;49m` : `[${s}]`);

export const ok = (s: string) => `${green("✓")} ${s}`;
export const bad = (s: string) => `${red("✗")} ${s}`;
export const warn = (s: string) => `${yellow("!")} ${s}`;
export const optional = (s: string) => `${dim("○")} ${dim(s)}`;

/** A home-relative path, so lines stay short. */
export const tilde = (path: string) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

/** Rows of [label, state, hint], with the columns lined up (colour codes don't count toward width). */
export function table(rows: Array<[string, string, string?]>): string {
  const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
  const w0 = Math.max(...rows.map((r) => visible(r[0])));
  const w1 = Math.max(...rows.map((r) => visible(r[1])));
  return rows.map(([a, b, c]) => `  ${a}${" ".repeat(w0 - visible(a))}   ${b}${c ? " ".repeat(w1 - visible(b)) + "   " + dim(c) : ""}`).join("\n");
}

/** A screen's title line: the badge, then the title. */
export const title = (s: string) => `\n  ${badge("OPEN MIC")}  ${bold(s)}\n`;

/** Numbered steps: the number in cyan, the label lined up, then the detail; more detail lines go under the detail. */
export function steps(rows: Array<[string, string, ...string[]]>): string {
  const marks = ["①", "②", "③", "④", "⑤"];
  const w = Math.max(...rows.map((r) => r[0].length));
  return rows
    .map(([label, detail, ...more], i) => [`  ${cyan(marks[i])} ${bold(label)}${" ".repeat(w - label.length)}   ${detail}`, ...more.map((m) => `    ${" ".repeat(w)}   ${dim(m)}`)].join("\n"))
    .join("\n");
}

/** Plain text in lines of at most `width` characters, broken at spaces. */
export function wrapPlain(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** A short section: a bold heading and dim bullets, each wrapped to fit a terminal. */
export const section = (heading: string, bullets: string[]) =>
  [`  ${bold(heading)}`, ...bullets.flatMap((b) => wrapPlain(b, 86).map((line, i) => `  ${i ? "  " : dim("•") + " "}${dim(line)}`))].join("\n");

/** The line that ends a screen: what to do next. */
export const next = (s: string) => `\n  ${cyan(bold("Next ›"))}  ${s}\n`;

/** Runs work with a spinner on a terminal (a plain line otherwise), then clears it. */
export async function spin<T>(label: string, work: () => Promise<T>): Promise<T> {
  if (!on) {
    console.log(`  ${label}`);
    return work();
  }
  const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
  let i = 0;
  const timer = setInterval(() => process.stdout.write(`\r  ${cyan(frames[i++ % frames.length])} ${dim(label)}`), 80);
  try {
    return await work();
  } finally {
    clearInterval(timer);
    process.stdout.write("\r\x1b[2K");
  }
}
