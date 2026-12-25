// Real runs, told as stories: open-mic.dev/stories/<agent>/, and the pills that lead to them on the first page.
// Everything a customer or an agent says here is from the run itself, shortened with "…". Numbers are the run's report.
import { DOWNLOAD, page } from "./layout.mjs";
import { airline } from "./stories/airline.mjs";
import { mini } from "./stories/mini-swe-agent.mjs";

export const STORIES = [airline, mini];
const OF = 24;

/** One conversation: what each side said, and in between what really happened. */
const chat = (faces, who, name, lines) =>
  `<div class="talk">${lines
    .map(([side, text]) =>
      side === "really"
        ? `<p class="really"><b>What really happened</b> ${text}</p>`
        : side === "end"
          ? `<p class="end">${text}</p>`
          : `<p class="${side}"><img src="${faces}/${side === "them" ? who : "agent"}.svg" width="36" height="36" alt="${side === "them" ? name : "The agent"}" /><span>${text}</span></p>`,
    )
    .join("")}</div>`;

/** One moment: the first try and after the fixes, side by side. They share one place on the page (public/story.js). */
const moment = (faces, [first, last], { who, name, later = { who, name }, before, after, fix }, i) => `<article class="moment" id="moment-${i + 1}">
  <div class="versus">
    <div><h4>${first}</h4>${chat(faces, who, name, before)}</div>
    <div class="now"><h4>${last}</h4>${chat(faces, later.who, later.name, after)}</div>
  </div>
  <p class="fix"><b>The fix</b> ${fix}</p>
</article>`;

const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TALK = icon('<path d="M4 5h16v11h-9l-4 4v-4H4z"/>');
const CLOCK = icon('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.500V12l3 2"/>');
const COIN = icon('<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.500c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.9 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.600M12 6.500V8M12 16v1.5"/>');
const SAID = icon('<path d="M5 6h14v9h-8l-4 3.500V15H5z"/>');
const PLAY = icon('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>');
const MERGE = icon('<circle cx="6.5" cy="6" r="2.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="M6.5 8.5v7M17.5 15.5V9.5a3 3 0 0 0-3-3H11M13 4l-2.5 2.5L13 9"/>');
const PAPER = icon('<path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12h5M10 15.5h5"/>');
const TICK = icon('<path d="M5 12.500l4.5 4.500L19 7.5"/>');

const PLACE = ["Reaches its AI model, nothing else", "No real keys inside", "Four tests at once", "A fresh start for every test", "Keeps going with the laptop shut"];

/** The one failure that ran through a whole round: what each user asked, how that ended then, and what they are told now. */
const crash = (faces, { title, why, before, after, error, asked, fix }) => `<section class="crash">
  <h2>${title}</h2>
  <p class="cause">${why}</p>
  <div class="crashed">
    <div class="heads"><h3>They asked</h3><h3><span>${before[0]}</span>${before[1]}</h3><h3><span>${after[0]}</span>${after[1]}</h3></div>
    ${asked.map(([id, name, q, round, a]) => `<div class="q"><p class="them"><img src="${faces}/${id}.svg" width="34" height="34" alt="${name}" /><span>${q}</span></p><p class="died"><b>Crashed</b><code>${error}</code></p><p class="told"><img src="${faces}/agent.svg" width="34" height="34" alt="The agent" /><span>${a}<small>Round ${round}</small></span></p></div>`).join("\n    ")}
  </div>
  <p class="fix"><b>The fix</b> ${fix}</p>
</section>`;

const last = (list) => list[list.length - 1];
const storyPage = (s) => `<main class="story" data-rounds="${s.scores.join(",")}">
<header>
  <div>
    <p class="kicker"><a href="${s.repo}">${s.agent}</a> <span>${s.stars}&nbsp;★</span></p>
    <h1>${s.title}</h1>
    <p class="dek">${s.dek}</p>
    <p class="go"><a class="btn" href="${s.path}watch/">${PLAY}Watch every conversation</a><a class="btn ghost" href="${s.pr}" target="_blank" rel="noreferrer">${MERGE}See the pull request</a><a class="btn ghost" href="${s.path}watch/run/report.pdf" download="${s.agent}-report.pdf">${PAPER}Report (PDF)</a></p>
  </div>
  <figure class="tally" aria-label="Tests passing: ${s.scores[0]} of ${OF} in round 1, then ${s.scores.slice(1, -1).join(", ")} and ${last(s.scores)} of ${OF}">
    <p><b class="count">${last(s.scores)}</b> <span>of ${OF} tests pass</span></p>
    <div class="grid" aria-hidden="true">${Array.from({ length: OF }, (_, i) => `<i${i < last(s.scores) ? ' class="ok"' : ""}></i>`).join("")}</div>
    <div class="when" role="group" aria-label="Show a round">${s.scores.map((_, i, all) => `<button type="button" aria-pressed="${i === all.length - 1}"${all.length > 5 ? ` aria-label="Round ${i + 1}">${i + 1}` : `>Round ${i + 1}`}</button>`).join("")}</div>
    <ul>${[TALK, CLOCK, COIN].map((d, i) => `<li>${d}${s.stats[i]}</li>`).join("")}</ul>
  </figure>
</header>

<section class="world">
  <h2>We built it a small world</h2>
  <div class="cells">
    <div><h3>${s.people.length} people</h3><ul>${s.people.map(([id, name, how]) => `<li><img src="${s.faces}/${id}.svg" width="32" height="32" alt="" /><b>${name}</b> ${how}</li>`).join("")}</ul></div>
    <div><h3>20 tasks</h3><ul>${s.tasks.map((t) => `<li>${SAID}${t}</li>`).join("")}</ul></div>
    <div class="on-runta"><h3><img src="/img/runta.png" width="20" height="20" alt="" />On a <a href="https://runta.com">Runta</a> computer</h3><ul>${PLACE.map((t) => `<li>${TICK}${t}</li>`).join("")}</ul></div>
  </div>
</section>

${s.crash ? `${crash(s.faces, s.crash)}

` : ""}<section class="moments" style="--n:${s.moments.length}">
  <div class="stage">
    <h2>Three moments, in their own words</h2>
    <div class="tabs" role="group" aria-label="Choose a moment">${s.moments.map((m, i) => `<button type="button" aria-pressed="${i === 0}"><b>${m.title}</b><span>${m.about}</span><i aria-hidden="true"></i></button>`).join("")}</div>
    <div class="shows">${s.moments.map((m, i) => moment(s.faces, s.when ?? ["First try", "After the fixes"], m, i)).join("")}</div>
  </div>
</section>

<section class="by-round">
  <h2>${s.roundsTitle}</h2>
  <ol>${s.rounds.map(([round, n, found, fixed], i, all) => `<li><div class="col" aria-hidden="true"><s style="flex:${OF - n}"></s><b style="flex:${n}"></b></div><div><h3>Round ${round}<span><b>${n}</b> of ${OF}</span></h3><p>${found}</p><p class="did"><b>${i < all.length - 1 ? "Fixed" : "Left"}</b> ${fixed}</p></div></li>`).join("")}</ol>
</section>

<section class="two">
  <div class="surprise">
    <h2>${s.surprise.title}</h2>
    <dl>${s.surprise.bars.map(([when, n]) => `<div><dt>${when}</dt><dd><i style="width:${(n / OF) * 100}%"></i></dd><dd class="n">${n} left happy</dd></div>`).join("")}</dl>
    <p>${s.surprise.text}</p>
  </div>
  <div>
    <h2>What's still open</h2>
    <ul class="left">
      ${s.open.map((o) => `<li>${o}</li>`).join("\n      ")}
    </ul>
    <p>All the fixes are in <a href="${s.pr}">one pull request</a>, on our copy.</p>
  </div>
</section>

<section class="ask-yours">
  <h2>${s.ask}</h2>
  <p class="do"><a class="btn big" href="/">Check my agent</a><a class="btn big mac ghost" href="${DOWNLOAD}">Download for Mac</a></p>
</section>
</main>`;

/** The run itself, in the watch page: recorded, so it needs no computer and no key (npm run demo builds it). */
const watchPage = (s) => `<main class="demo">
  <p><a href="${s.path}">← The story</a><b>${s.agent}, ${s.watched}.</b> From ${s.scores[0]} of ${OF} passing to ${last(s.scores)}. Play it, or open any test.</p>
  <iframe src="${s.path}watch/run/" title="The recorded run of ${s.agent}, played back"></iframe>
</main>`;

export const storyPages = () =>
  STORIES.flatMap((s) => [
    { path: `${s.path.slice(1)}watch/index.html`, html: page({ title: `Watch ${s.agent} get tested`, description: `Every conversation of a real run, round by round: ${s.scores[0]} of ${OF} tests passing, then ${last(s.scores)}.`, path: `${s.path}watch/`, foot: false, body: watchPage(s) }) },
    { path: `${s.path.slice(1)}index.html`, html: page({ title: s.title.replace(/\.$/, ""), description: s.about, path: s.path, body: storyPage(s), scripts: `<script type="module" src="/story.js"></script>` }) },
  ]);

/** On the first page, under the steps: small enough to be seen without scrolling. */
export const storyPills = () =>
  `<b>Tested. Broken. Fixed.</b>${STORIES.map((s) => `<a href="${s.path}"><img src="${s.faces}/agent.svg" width="24" height="24" alt="" />${s.agent} <small>${s.stars}&nbsp;★</small><i aria-hidden="true">→</i></a>`).join("")}`;
