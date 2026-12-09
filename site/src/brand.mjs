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

/** The hero's microphone: the mark's head and cradle on a tall stand, with the live light. `s` is one pixel's size. */
const TALL = ["...hhh...", "..hhhhh..", "w.hhhhh.w", "w.hhhhh.w", ".w.hhh.w.", "..wwwww..", "....w....", "....w....", "....w....", "....w....", "....w....", "....w....", "....w....", ".wwwwwww."];
export function stageMic(s = 20) {
  const w = 13 * s;
  const h = TALL.length * s;
  return `<svg class="stage-mic" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${pixels(TALL, 0, s, (c) => (c === "h" ? INK : STAND))}<rect class="blink" x="${7.4 * s}" y="0" width="${1.2 * s}" height="${1.2 * s}" fill="${LIVE}"/></svg>`;
}

/**
 * The crowd along the bottom of the hero: two rows of pixel heads, seen from behind. Each row is an SVG used as a mask,
 * so the heads take the page's own grainy background and the front row runs into the page below. They tile sideways.
 */
export function crowdRow(which) {
  let seed = which === "front" ? 11 : 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const W = 1600;
  const H = 150;
  const [u, step, spread] = which === "front" ? [9, 96, 36] : [6, 60, 24];
  const person = (x, lift) => {
    const sy = H - lift - 3 * u; // shoulders
    const hy = sy - 5 * u; // head
    return [-W, 0, W]
      .map((dx) => x + dx)
      .map((cx) => `<rect x="${cx - 1.5 * u}" y="${hy}" width="${3 * u}" height="${5 * u}"/><rect x="${cx - 2.5 * u}" y="${hy + u}" width="${5 * u}" height="${3 * u}"/><rect x="${cx - 4.5 * u}" y="${sy}" width="${9 * u}" height="${H}"/><rect x="${cx - 5.5 * u}" y="${sy + u}" width="${11 * u}" height="${H}"/>`)
      .join("");
  };
  let people = "";
  for (let x = 20; x < W - step / 2; x += step + Math.floor(rand() * spread)) people += person(x, which === "front" ? Math.floor(rand() * 3) * 9 - 14 : 34 + Math.floor(rand() * 4) * 6);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="#fff">${people}</svg>`;
}
