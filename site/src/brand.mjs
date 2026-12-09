// The mark and the wordmark, as SVG: the same pixels the window's header and the README banner draw
// (packages/runner/src/window-look.ts, scripts/brand-assets.mjs). A microphone, its red live light, OPEN MIC in a
// 5x7 dot-matrix font.
const FONT = {
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
};
const MIC = ["...hhh...", "..hhhhh..", "w.hhhhh.w", "w.hhhhh.w", ".w.hhh.w.", "..wwwww..", "....w....", "..wwwww.."];

export const INK = "#f2f0ea";
export const STAND = "#a09e97";
export const LIVE = "#ff453a";

const pixels = (rows, x0, s, colour) =>
  rows.flatMap((row, y) => [...row].map((c, x) => (c === "." ? "" : `<rect x="${x0 + x * s}" y="${y * s}" width="${s}" height="${s}" fill="${typeof colour === "function" ? colour(c) : colour}"/>`))).join("");

/** The microphone and its light, alone: `s` is one pixel's size. */
export function mark(s = 3) {
  const w = 13 * s;
  return `<svg class="mark" width="${w}" height="${8 * s}" viewBox="0 0 ${w} ${8 * s}" aria-hidden="true">${pixels(MIC, 0, s, (c) => (c === "h" ? INK : STAND))}<rect x="${10 * s}" y="0" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/></svg>`;
}

/** The mark and OPEN MIC, in one SVG. */
export function wordmark(s = 3) {
  let x = 14 * s;
  let out = pixels(MIC, 0, s, (c) => (c === "h" ? INK : STAND)) + `<rect x="${10 * s}" y="0" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/>`;
  for (const word of ["OPEN", "MIC"]) {
    for (const ch of word) {
      out += pixels(FONT[ch], x, s, INK);
      x += (FONT[ch][0].length + 1) * s;
    }
    x += 2 * s;
  }
  const w = x - 3 * s;
  return `<svg class="wordmark" width="${w}" height="${8 * s}" viewBox="0 0 ${w} ${8 * s}" role="img" aria-label="Open Mic">${out}</svg>`;
}

/** The site's icon: the microphone on a dark tile. */
export function favicon() {
  const s = 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#111111"/><g transform="translate(5 8)">${pixels(MIC, 0, s, (c) => (c === "h" ? INK : STAND))}<rect x="${10 * s}" y="-2" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/></g></svg>`;
}
