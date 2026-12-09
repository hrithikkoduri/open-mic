// The landing page.
import { RUNTA, SUBHEAD, TAGLINE, page } from "./layout.mjs";

/** The recorded airline run (packages/progress-page/src/recordings/booking-safety.json): each test of each round, P passed, F failed. */
const ROUNDS = ["FFFFFPFFFFFF", "PPPPPPFPPPPP", "PPPPPPPPPPPP"];

const cells = (row) => [...row].map((c) => `<i data-s="${c === "P" ? "pass" : "fail"}"></i>`).join("");
const round = (row, n) => {
  const passed = [...row].filter((c) => c === "P").length;
  return `<li>
        <span class="label">Round ${n + 1}</span>
        <b>${passed}<small> of ${row.length}</small></b>
        <span class="cells" role="img" aria-label="${passed} of ${row.length} tests passing">${cells(row)}</span>
      </li>`;
};

const command = (text, note = "") => `<div class="cmd"><span class="prompt" aria-hidden="true">$</span><code>${text}</code>${note ? `<span class="cmd-note">${note}</span>` : ""}</div>`;

export const home = () =>
  page({
    path: "/",
    body: `<main>
<section class="hero wrap">
  <p class="eyebrow"><i class="live"></i>A simulated world for AI agents</p>
  <h1>${TAGLINE}</h1>
  <p class="sub">${SUBHEAD}</p>
  <div class="actions">
    <button class="install" type="button" data-copy="npm install -g open-mic" aria-label="Copy the install command">
      <span class="prompt" aria-hidden="true">$</span><code>npm install -g open-mic</code><span class="copy">copy</span>
    </button>
    <a class="btn" href="demo/">Watch a real run</a>
    <a class="btn ghost" href="docs/">Read the docs</a>
  </div>
  <figure class="shot">
    <img src="img/window.png" alt="The Open Mic window: Claude Code on the left asking where to start, and on the right a panel with your next move and a map of the run" width="2304" height="1350" />
    <figcaption><code>open-mic</code> in your agent's repo. Your Claude Code on the left; on the right, your next move and where everything runs.</figcaption>
  </figure>
</section>

<section class="band">
  <div class="wrap result">
    <div>
      <p class="label">A real run, recorded</p>
      <h2>It bombed. Then it didn't.</h2>
      <p>A sample airline agent walked in with three rules, the first being <em>never cancel or rebook without explicit confirmation of the right booking</em>. It passed 1 of 12 tests.</p>
      <p>Claude Code read every failure, fixed the agent's code, and sent it back out. Three rounds, <b>$1.38</b> of test LLM spend, one pull request.</p>
      <p><a class="more" href="demo/">Scrub through the whole run</a></p>
    </div>
    <ol class="rounds">
      ${ROUNDS.map(round).join("\n      ")}
    </ol>
  </div>
</section>

<section class="wrap block">
  <p class="label">The world</p>
  <h2>Nothing in it is real. All of it is yours to set.</h2>
  <p class="lede">The people your agent talks to, what they want and every outside service it calls are simulated. So the hard cases stop being rare: they show up every round, on schedule, until your agent handles them.</p>
  <div class="cards">
    <article>
      <p class="label">Simulated users</p>
      <h3>People with opinions</h3>
      <p>Named, moody and in a hurry: curt, vague, pushy. Each one keeps talking until they're satisfied, or done with you. Then they get shuffled onto other tasks, so no fix can lean on the polite one.</p>
    </article>
    <article>
      <p class="label">Simulated tasks</p>
      <h3>Situations, not prompts</h3>
      <p>Written from your own code and the rules you set: the mistyped confirmation number, the refund nobody is owed, the follow-up nobody planned for. You tick, untick and tune them before anything runs.</p>
    </article>
    <article>
      <p class="label">Simulated services</p>
      <h3>Outside calls, answered inside</h3>
      <p>Every API your agent calls is answered here, never by the real thing. Two dials: how much the replies vary, and how often things break. Timeouts, 500s, rate limits, the odd 401.</p>
    </article>
  </div>
  <p class="aside"><b>And a judge.</b> It reads every conversation and every tool call against your rules, and says whose fault a failure was: your agent's, or the test's.</p>
</section>

<section class="band">
  <div class="wrap block">
    <p class="label">How a run goes</p>
    <h2>Say what must never go wrong. Then go do something else.</h2>
    <ol class="steps">
      <li><b>Audit</b><span>Claude Code reads your agent: leaked keys, outside hosts, token waste. Free, no account.</span></li>
      <li><b>Plan</b><span>Goals, tasks and simulated users, written from your code. You confirm them in a form.</span></li>
      <li><b>Runta</b><span>You sign in and store your agent's LLM key. Two computers start.</span></li>
      <li><b>Rounds</b><span>Test, judge, fix, commit. Again, until your agent holds up or the budget says stop.</span></li>
      <li><b>Pull request</b><span>One commit per round, and a report of what failed and what changed.</span></li>
    </ol>
    <div class="map" role="img" aria-label="Your laptop hands the run to two computers on Runta, which end in a pull request on GitHub">
      <div class="box">
        <p class="label">1 · Your laptop</p>
        <p>Your own Claude Code, with the Open Mic plugin. The audit, the plan and the sign-in happen here.</p>
      </div>
      <p class="hop">Claude Code moves here</p>
      <div class="box runta">
        <p class="label">2 · Runta</p>
        <div class="box inner">
          <p class="label">Playground computer</p>
          <p>Claude Code runs the rounds. Simulated users talk to your agent; the judge grades every conversation.</p>
        </div>
        <p class="hop small">each test, every reply</p>
        <div class="box inner">
          <p class="label">Agent computer · locked down</p>
          <p>Your agent, installed from your repo. It reaches only its LLM, and the key is added on the way out: never inside.</p>
        </div>
      </div>
      <p class="hop">fixes and a report</p>
      <div class="box">
        <p class="label">3 · GitHub</p>
        <p>A branch with one commit per round of fixes, and a pull request from your account.</p>
      </div>
    </div>
    <p class="aside">Close the laptop once the rounds start. <code>open-mic logoff</code> leaves the run going; <code>open-mic</code> comes back to it.</p>
  </div>
</section>

<section class="wrap block">
  <p class="label">The watch page</p>
  <h2>Send someone the link. Let them watch it bomb.</h2>
  <p class="lede">Every run has a page for the browser: Claude Code's work, the conversation happening now, each test of the round and the diff of every commit. Live while it runs, a replay after.</p>
  <a class="shot play" href="demo/">
    <img src="img/watch-page.png" alt="The watch page during round 2: Claude Code's work, a simulated user talking to the agent, the round's tests and the code changes" width="2400" height="1500" loading="lazy" />
    <span class="btn">Play the recorded run</span>
  </a>
</section>

<section class="band">
  <div class="wrap block start">
    <div>
      <p class="label">Start</p>
      <h2>Three lines. Claude Code takes it from there.</h2>
      <p class="lede">Needs Node 22+ and <a href="https://claude.com/claude-code">Claude Code</a>. The audit is free and needs no account. The full run needs a free <a href="${RUNTA}">Runta</a> account.</p>
      <p><a class="more" href="docs/quick-start/">The quick start, step by step</a></p>
    </div>
    <div class="term">
      ${command("npm install -g open-mic")}
      ${command("open-mic setup", "adds it to Claude Code")}
      ${command("open-mic", "in your agent's repo")}
      <p class="term-note">Claude Code walks you through the rest.</p>
    </div>
  </div>
</section>

<section class="wrap block">
  <p class="label">Keys and safety</p>
  <h2>Your agent never holds its own key.</h2>
  <ul class="facts">
    <li><b>Keys never go in chat.</b> You type them into a hidden prompt; they are checked and stored as Runta secrets, not on your disk.</li>
    <li><b>The agent computer is locked down.</b> It reaches its LLM and nothing else. The real key is swapped in as the request leaves.</li>
    <li><b>A budget you set.</b> A dollar limit on the tests' LLM spend. At 100% the run stops.</li>
    <li><b>One command ends it all.</b> <code>open-mic shutdown</code> deletes the computers, the keys and the sign-in.</li>
  </ul>
</section>
</main>`,
  });
