// The mark and the wordmark, the same pixels as the window's header and the site (site/src/brand.mjs): a microphone,
// its red live light, and OPEN MIC in a 5x7 dot-matrix font.
const FONT: Record<string, string[]> = {
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
};
const MIC = ["...hhh...", "..hhhhh..", "w.hhhhh.w", ".w.hhh.w.", "..wwwww..", "....w....", "..wwwww.."];
const INK = "#f2f0ea";
const STAND = "#a09e97";
const LIVE = "#ff453a";

const pixels = (rows: string[], x0: number, s: number, colour: (c: string) => string) =>
  rows.flatMap((row, y) => [...row].map((c, x) => (c === "." ? "" : `<rect x="${x0 + x * s}" y="${y * s}" width="${s}" height="${s}" fill="${colour(c)}"/>`))).join("");

const mic = (s: number) => pixels(MIC, 0, s, (c) => (c === "h" ? INK : STAND)) + `<rect x="${10 * s}" y="0" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/>`;

export function mark(s = 3): string {
  const w = 12 * s;
  return `<svg width="${w}" height="${7 * s}" viewBox="0 0 ${w} ${7 * s}" shape-rendering="crispEdges" aria-hidden="true">${mic(s)}</svg>`;
}

export function wordmark(s = 2): string {
  let x = 14 * s;
  let out = mic(s);
  for (const word of ["OPEN", "MIC"]) {
    for (const ch of word) {
      out += pixels(FONT[ch], x, s, () => (word === "MIC" ? LIVE : INK));
      x += (FONT[ch][0].length + 1) * s;
    }
    x += 2 * s;
  }
  const w = x - 3 * s;
  return `<svg width="${w}" height="${7 * s}" viewBox="0 0 ${w} ${7 * s}" shape-rendering="crispEdges" role="img" aria-label="Open Mic">${out}</svg>`;
}
