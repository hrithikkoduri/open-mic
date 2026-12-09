// A rounded box with a label in its top border and a short accent segment that travels around the border (SPEC §5.10):
// NOW is bright with an yellow segment, YOUR MOVE yellow with a bright one. Pure: `tick` moves the segment.
const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const padTo = (s: string, n: number) => s + " ".repeat(Math.max(0, n - visible(s)));

const SEGMENT = 6;

/** The box's lines, `width` columns wide; body lines are padded to fit between the side borders. */
export function animatedBox(body: string[], width: number, label: string, border: (s: string) => string, accent: (s: string) => string, tick: number): string[] {
  const W = Math.max(visible(label) + 6, width);
  const H = body.length + 2;
  const perimeter = 2 * W + 2 * (H - 2);
  const start = (tick * 1) % perimeter;
  const lit = (p: number) => (p - start + perimeter) % perimeter < SEGMENT;
  const paint = (ch: string, p: number) => (lit(p) ? accent(ch) : border(ch));

  // Top row, left to right (positions 0 … W-1); the label sits in it and isn't recoloured.
  const labelW = visible(label);
  let top = paint("╭", 0) + paint("─", 1) + label;
  for (let x = 2 + labelW; x < W - 1; x++) top += paint("─", x);
  top += paint("╮", W - 1);
  const lines = [top];
  // Right side runs down (W … W+H-3), the left side runs up (the last H-2 positions).
  body.forEach((l, i) => {
    const right = W + i;
    const left = perimeter - 1 - i;
    lines.push(`${paint("│", left)} ${padTo(l, W - 4)} ${paint("│", right)}`);
  });
  // Bottom row, right to left (W+H-2 … 2W+H-3).
  let bottom = "";
  for (let x = 0; x < W; x++) {
    const p = W + (H - 2) + (W - 1 - x);
    bottom += paint(x === 0 ? "╰" : x === W - 1 ? "╯" : "─", p);
  }
  lines.push(bottom);
  return lines;
}
