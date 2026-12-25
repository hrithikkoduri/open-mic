// open-mic.dev/why-runta/: why a simulated world runs on Runta, in six short scenes on one stage. The words are in
// src/why/scenes.mjs, the stage in src/why/main.js, and the voice in public/voice/why (scripts/voice.mjs makes it).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUNTA, page } from "./layout.mjs";
import { SCENES } from "./why/scenes.mjs";

const made = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "voice", "why", "manifest.json");
const voice = existsSync(made) ? JSON.parse(readFileSync(made, "utf8")) : {};
/** A scene's clip, only when it says what the scene says now. */
const clip = ({ id, say }) => (voice[id]?.text === say ? ` data-clip="/voice/why/${id}.mp3?v=${voice[id].version}" data-seconds="${voice[id].seconds}"` : "");
const seconds = SCENES.reduce((sum, s) => sum + (voice[s.id]?.seconds ?? 7) + 0.45, 0);
/** How long the story is, for the link that leads to it. */
export const LENGTH = `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${d}</svg>`;

const body = `<noscript><style>.scenes { display: block; padding: 40px 0; } .scenes > * { visibility: visible !important; opacity: 1 !important; translate: 0 0 !important; margin-bottom: 56px; } .player, .start { display: none !important; }</style></noscript>
<main class="why-page">
  <div class="world-stage"><canvas aria-hidden="true"></canvas></div>
  <div class="scenes">
    <div class="opening">
      <p class="kick"><img src="/img/runta.png" width="22" height="22" alt="" />Why Runta</p>
      <h1>The best place to put a simulated world</h1>
      <button type="button" class="start btn big">${icon('<path d="M7 4.5v15l12.500-7.500z" fill="currentColor"/>')}Play the story <small>${LENGTH}</small></button>
    </div>
    ${SCENES.map((s, i) => `<section class="scene" id="${s.id}"${clip(s)}>\n      <h2>${s.title}</h2>\n      <p>${s.text}</p>${i === SCENES.length - 1 ? `\n      <p class="do"><a class="btn big" href="/">Check my agent</a><a class="btn big ghost" href="${RUNTA}" target="_blank" rel="noreferrer">Start on Runta ↗</a></p>` : ""}\n    </section>`).join("\n    ")}
  </div>
  <div class="player">
    <button type="button" class="play" aria-label="Play">${icon('<path class="to-play" d="M7.500 4.5v15l12-7.500z" fill="currentColor"/><path class="to-pause" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" fill="currentColor"/>')}</button>
    <ol class="stops">${SCENES.map((s) => `<li><button type="button"><i aria-hidden="true"></i><span>${s.name}</span></button></li>`).join("")}</ol>
    <button type="button" class="sound" aria-pressed="true" aria-label="Turn the sound off">${icon('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"><path class="waves" d="M15 9.200a4 4 0 0 1 0 5.600M17.500 6.800a7.400 7.400 0 0 1 0 10.400"/><path class="cross" d="M15.500 9.500l5 5M20.500 9.500l-5 5"/></g>')}</button>
  </div>
</main>`;

export const whyPage = () => ({
  path: "why-runta/index.html",
  html: page({
    title: "Why Runta",
    description: "Why a simulated world for your AI agent runs on Runta: sealed, always on, four at once, and no keys inside. A short story with sound.",
    path: "/why-runta/",
    foot: false,
    body,
    scripts: `<script type="module" src="/why.js"></script>`,
  }),
});

/** On the first page, above the headline. */
export const whyLink = () => `<a class="why-link" href="/why-runta/"><img src="/img/runta.png" width="20" height="20" alt="" /><span>Why Runta for simulated worlds</span><small>${LENGTH}</small>${icon('<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>')}</a>`;
