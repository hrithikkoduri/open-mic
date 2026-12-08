// Terminal styling for apl: colour only on a real terminal, and never when NO_COLOR is set.
import { homedir } from "node:os";

const on = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);

export const bold = paint(1);
export const dim = paint(2);
export const green = paint(32);
export const red = paint(31);
export const yellow = paint(33);

export const ok = (s: string) => `${green("✓")} ${s}`;
export const bad = (s: string) => `${red("✗")} ${s}`;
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
