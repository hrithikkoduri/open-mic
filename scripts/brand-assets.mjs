// Draws the README's two pictures into docs/: the Open Mic banner (the microphone mark, its red live light and the
// pixel wordmark, the same shapes the window's header uses) and the diagram of how a run goes. Run: node scripts/brand-assets.mjs
import { mkdirSync, writeFileSync } from "node:fs";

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
const INK = "#f2f0ea";
const STAND = "#a09e97";
const LIVE = "#ff453a";
const BG = "#101010";
const CARD = "#171717";
const LINE = "#303030";
const MUTED = "#a1a1a1";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const pixels = (rows, x0, y0, s, colour) =>
  rows
    .flatMap((row, y) =>
      [...row].map((c, x) => (c === "." ? "" : `<rect x="${x0 + x * s}" y="${y0 + y * s}" width="${s}" height="${s}" fill="${typeof colour === "function" ? colour(c) : colour}"/>`)),
    )
    .join("");

function wordmark(x0, y0, s) {
  let x = x0;
  let out = pixels(MIC, x, y0, s, (c) => (c === "h" ? INK : STAND));
  x += 10 * s;
  out += `<rect x="${x}" y="${y0}" width="${2 * s}" height="${2 * s}" fill="${LIVE}"/>`;
  x += 4 * s;
  for (const word of ["OPEN", "MIC"]) {
    for (const ch of word) {
      out += pixels(FONT[ch], x, y0, s, word === "MIC" ? LIVE : INK);
      x += (FONT[ch][0].length + 1) * s;
    }
    x += 2 * s;
  }
  return { svg: out, width: x - 3 * s - x0 };
}

function banner() {
  const s = 12;
  const mark = wordmark(0, 0, s);
  const W = 1200;
  const H = 320;
  const x = Math.round((W - mark.width) / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Open Mic">
<rect width="${W}" height="${H}" rx="18" fill="${BG}"/>
<g transform="translate(${x} 78)">${mark.svg}</g>
<text x="${W / 2}" y="238" text-anchor="middle" font-family="${MONO}" font-size="24" fill="${INK}">A tough world to please, built for your AI agent to get better in.</text>
<text x="${W / 2}" y="274" text-anchor="middle" font-family="${MONO}" font-size="17" fill="${MUTED}">Simulated users, tasks and services where your agent can bomb its way to reliability.</text>
</svg>
`;
}

const text = (x, y, s, opts = {}) =>
  `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${opts.size ?? 15}" fill="${opts.fill ?? MUTED}"${opts.bold ? ' font-weight="600"' : ""}${opts.anchor ? ` text-anchor="${opts.anchor}"` : ""}>${s}</text>`;
const box = (x, y, w, h, title, lines, opts = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${opts.fill ?? CARD}" stroke="${opts.stroke ?? LINE}"/>` +
  text(x + 18, y + 30, title, { fill: INK, bold: true, size: 14 }) +
  lines.map((l, i) => text(x + 18, y + 58 + i * 23, l, { size: 14 })).join("");
const arrow = (x1, y1, x2, y2, label, lx, ly) =>
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="1.6" marker-end="url(#tip)"/>` + (label ? text(lx, ly, label, { size: 13, fill: INK, anchor: "middle" }) : "");

function architecture() {
  const W = 1280;
  const H = 640;
  const steps = ["every task meets its simulated user", "a judge grades each conversation", "Claude Code fixes what failed", "one commit", "again"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="How an Open Mic run goes: your laptop, two computers on Runta, and a pull request on GitHub">
<defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${INK}"/></marker></defs>
<rect width="${W}" height="${H}" rx="18" fill="${BG}"/>
${text(40, 52, "HOW A RUN GOES", { fill: INK, bold: true, size: 16 })}

${box(40, 84, 290, 300, "1 · YOUR LAPTOP", ["Your own Claude Code,", "with the Open Mic plugin.", "", "Audit: leaked keys, outside", "hosts, token waste.", "Plan: goals, tasks and", "simulated users. You confirm.", "Sign in to Runta, add the", "LLM key (never in chat)."])}

<rect x="450" y="84" width="450" height="430" rx="8" fill="none" stroke="${INK}" stroke-dasharray="5 5"/>
${text(470, 114, "2 · RUNTA", { fill: INK, bold: true, size: 14 })}
${box(470, 132, 410, 168, "PLAYGROUND COMPUTER", ["Claude Code moves here and runs the rounds.", "Simulated users talk to your agent;", "a judge grades every conversation.", "Serves the live watch page."])}
${box(470, 332, 410, 158, "AGENT COMPUTER · locked down", ["Your agent, installed from this repo.", "Simulated services answer its outside calls.", "It reaches only its LLM. Runta adds the", "key on the way out: never inside."])}
${arrow(600, 300, 600, 330, "", 0, 0)}
${arrow(750, 330, 750, 302, "", 0, 0)}
${text(586, 320, "each test", { size: 12, anchor: "end" })}
${text(764, 320, "every reply", { size: 12 })}

${box(1010, 84, 230, 300, "3 · GITHUB", ["A branch with one", "commit per round", "of fixes.", "", "A pull request", "and a report:", "what failed, what", "changed, what", "passes now."])}

${arrow(334, 216, 446, 216, "Claude Code", 390, 198)}
${text(390, 240, "moves here", { size: 13, fill: INK, anchor: "middle" })}
${arrow(904, 216, 1006, 216, "fixes and", 955, 198)}
${text(955, 240, "a report", { size: 13, fill: INK, anchor: "middle" })}

<rect x="40" y="544" width="1200" height="64" rx="8" fill="${CARD}" stroke="${LINE}"/>
${text(60, 582, "A ROUND", { fill: INK, bold: true, size: 14 })}
<text x="170" y="582" font-family="${MONO}" font-size="13" fill="${MUTED}" xml:space="preserve">${steps.join(`<tspan fill="${INK}">  →  </tspan>`)}</text>
</svg>
`;
}

mkdirSync(new URL("../docs/", import.meta.url), { recursive: true });
writeFileSync(new URL("../docs/banner.svg", import.meta.url), banner());
writeFileSync(new URL("../docs/architecture.svg", import.meta.url), architecture());
console.log("docs/banner.svg, docs/architecture.svg");
