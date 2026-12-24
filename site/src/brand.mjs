// The site's icon: the microphone and its red live light, the same pixels the app draws (apps/desktop/src/brand.ts).
// The name beside it is a file, public/img/wordmark.svg.
/** Seven pixel rows, like the letters: h is the head, w the cradle that holds it, the stem and the foot. */
const MIC = ["...hhh...", "..hhhhh..", "w.hhhhh.w", ".w.hhh.w.", "..wwwww..", "....w....", "..wwwww.."];

const INK = "#f2f0ea";
const STAND = "#a09e97";
const LIVE = "#ff453a";

const pixels = (rows, x0, s, colour) =>
  rows.flatMap((row, y) => [...row].map((c, x) => (c === "." ? "" : `<rect x="${x0 + x * s}" y="${y * s}" width="${s}" height="${s}" fill="${typeof colour === "function" ? colour(c) : colour}"/>`))).join("");

/** The site's icon: the microphone on a dark tile. */
export function favicon() {
  const s = 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#111111"/><g transform="translate(5 9)">${pixels(MIC, 0, s, (c) => (c === "h" ? INK : STAND))}<rect x="${10 * s}" y="-2" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/></g></svg>`;
}
