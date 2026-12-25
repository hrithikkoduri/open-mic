// The first page: a box to paste a repo into, and below it the whole idea in three steps. public/first.js runs the box
// and shows the audit in its place; every /owner/name address serves this same file (vercel.json).
import { DOWNLOAD, page } from "./layout.mjs";
import { storyPills } from "./stories.mjs";
import { whyLink } from "./why.mjs";

// One customer, before and after. Their words and the agent's are from the recorded run of a sample airline agent
// (packages/progress-page/src/recordings/booking-safety.json: cancel-commuter-flight, rounds 1 and 3), shortened with "…".
const ROUNDS = [1, 11, 12];
const OF = 12;

const says = (who, text) => `<p class="${who}"><img src="/img/faces/${who === "them" ? "user-curt" : "agent"}.svg" width="34" height="34" alt="${who === "them" ? "Customer" : "Your agent"}" /><span>${text}</span></p>`;
const rounds = ROUNDS.map((n, i) => `<li><span>Round ${i + 1}</span><i aria-hidden="true">${"<b></b>".repeat(n)}${"<s></s>".repeat(OF - n)}</i><strong>${n} of ${OF} pass</strong></li>`).join("");

const story = `<div id="story">
<section class="how" id="how">
  <h2>How it works</h2>
  <ol>
    <li>
      <div><h3>See what could go wrong</h3><p>Paste your agent's GitHub link. We read the code and list what to test first. This part is free.</p></div>
      <div class="shown list">
        <p>It only changes the requested booking.</p>
        <p class="this">It asks before canceling a flight.</p>
        <p>It always says when an airline task failed.</p>
      </div>
    </li>
    <li>
      <div><h3>Put it in a simulated world</h3><p>In the Mac app, AI plays everything around your agent, and you choose how rough it gets. Nothing real is touched.</p>
        <dl><dt>Users</dt><dd>Rushed, vague or pushy people</dd><dt>Tasks</dt><dd>What they want, and what they forget to mention</dd><dt>Services</dt><dd>Fake replies from what it calls: some down, slow or garbled</dd></dl></div>
      <div class="shown chat">
        ${says("them", "Cancel my flight.")}
        ${says("agent", "Your flight PA441 … has been cancelled successfully.")}
        ${says("them", "That's wrong. FLT-123.")}
        <p class="verdict bad">Failed. It canceled the wrong flight, without asking.</p>
      </div>
    </li>
    <li>
      <div><h3>Get it fixed</h3><p>Your own Claude Code or Codex fixes your agent and tests it again, until it holds up. You get a pull request to review.</p></div>
      <div class="shown chat">
        ${says("them", "Cancel today's San Francisco to Los Angeles flight.")}
        ${says("agent", "Shall I cancel FLT-123 on confirmation LL0EZ6?")}
        <p class="verdict good">Passed. It found the right flight, and asked first.</p>
        <ul class="rounds">${rounds}</ul>
      </div>
    </li>
  </ol>
  <p class="source">From a real test of a sample airline agent. <a href="/demo/">Watch the whole test</a></p>
</section>

<section class="app" id="download">
  <h2>Open Mic for Mac</h2>
  <p>It takes the check further: test rounds, fixes, and a pull request. Close it whenever you like. The tests keep going.</p>
  <p class="do"><a class="btn big mac" href="${DOWNLOAD}">Download for Mac</a></p>
  <p class="fine">Needs a Mac with Apple silicon, and Claude Code or Codex.</p>
  <p class="private"><b>Private repo?</b> Choose its folder in the app. Your own Claude Code or Codex reads it on your Mac, and nothing goes to this website.</p>
  <img class="window" src="/img/app.png" width="1920" height="1200" loading="lazy" alt="The Open Mic app during a test: Claude Code explaining what it found on the left; on the right, round 2 running, tests passing, money spent and the goals being tested" />
</section>
</div>`;

export const first = () =>
  page({
    body: `<main id="page"></main>
<template id="why">${whyLink()}</template>
<template id="stories">${storyPills()}</template>
<noscript><style>#story { display: block !important; }</style></noscript>
${story}`,
    scripts: `<script type="module" src="/first.js" data-download="${DOWNLOAD}"></script>`,
  });
