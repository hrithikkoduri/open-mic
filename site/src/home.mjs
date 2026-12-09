// The landing page.
import { GITHUB, RUNTA, SUBHEAD, TAGLINE, page } from "./layout.mjs";
import { runMap } from "./parts.mjs";

// The numbers, the commits and the lines in the "Simulated users" card are from the demo run: a sample airline agent,
// recorded (packages/progress-page/src/recordings/booking-safety.json). The hero's hecklers are written examples.

/** Each test of each round: P passed, F failed. */
const ROUNDS = ["FFFFFPFFFFFF", "PPPPPPFPPPPP", "PPPPPPPPPPPP"];

/** The hecklers: the kind of thing each sort of simulated user says, and the face the watch page gives that manner. */
const HECKLES = [
  ["That's the wrong order. Again.", "curt and impatient", "user-curt"],
  ["Um… I think it was last Tuesday? Maybe the one before.", "anxious and vague", "user-anxious"],
  ["That is not what I asked for.", "calm and precise", "user-calm"],
  ["I'm a gold member. Make an exception.", "pushy negotiator", "user-pushy"],
];

/** The demo run's two rounds of fixes, counting only the lines of the agent's own code: what a pull request holds. */
const COMMITS = [
  ["2abf3f4", "Round 1", "Fix handoff crash; mutating tools verify the confirmation number, cancel needs explicit yes, rebook needs the chosen flight; stop inventing bookings", 216, 95],
  ["d5e743e", "Round 2", "Add read-only lookup_booking, required before any change; update_seat refuses a booking that doesn't hold the customer's flight", 48, 5],
];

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
const dial = (label, tenths) => `<div class="dial"><span>${label}</span><span class="track" aria-hidden="true">${"<i data-on></i>".repeat(tenths)}${"<i></i>".repeat(10 - tenths)}</span><b>${tenths * 10}%</b></div>`;

/** A picture in a window frame: a terminal's, or a browser's with its address. */
const frame = (kind, title, inner) => `<div class="frame" data-kind="${kind}">
        <div class="frame-bar"><span class="frame-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="frame-title">${title}</span></div>
        ${inner}
      </div>`;

export const home = () =>
  page({
    path: "/",
    body: `<main>
<section class="hero">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="eyebrow"><i class="live blink"></i>A simulated world for AI agents</p>
      <h1>${TAGLINE}</h1>
      <p class="sub">${SUBHEAD}</p>
      <div class="actions">
        <button class="install" type="button" data-copy="npm install -g open-mic" aria-label="Copy the install command">
          <span class="prompt" aria-hidden="true">$</span><code>npm install -g open-mic</code><span class="copy">copy</span>
        </button>
        <span class="break"></span>
        <a class="btn" href="demo/">Watch a demo run</a>
        <a class="btn ghost" href="docs/">Read the docs</a>
        <a class="btn ghost" href="${GITHUB}">GitHub</a>
      </div>
    </div>
    <div class="stage" aria-hidden="true">
      <svg class="spot" viewBox="0 0 400 560" preserveAspectRatio="none">
        <polygon points="200,-40 6,504 394,504" />
        <polygon points="200,-40 104,504 296,504" />
        <ellipse cx="200" cy="504" rx="194" ry="26" />
      </svg>
      <div class="act">
        <img class="agent" src="img/faces/agent.svg" width="208" height="208" alt="" />
        <span class="typing"><i></i><i></i><i></i></span>
        <span class="act-label"><i class="live blink"></i>Your agent</span>
      </div>
      ${HECKLES.map(([said, who, face], i) => `<p class="heckle" data-n="${i + 1}"><span class="who"><img src="img/faces/${face}.svg" width="24" height="24" alt="" />${who}</span>${said}</p>`).join("\n      ")}
    </div>
  </div>
  <div class="crowd" aria-hidden="true"><i data-row="back"></i><i data-row="front"></i></div>
</section>

<section class="band">
  <div class="wrap block">
    <div class="away-top">
      <div>
        <p class="label">No babysitting</p>
        <h2>Start it. Shut the laptop. Come back to a pull request.</h2>
        <p class="lede">Most agent testing needs a human in the chair. This doesn't. When the rounds start, your Claude Code moves to a computer on Runta and takes the whole conversation with it. The testing, the fixing and the committing carry on without you.</p>
      </div>
      <div class="term">
        ${command("open-mic logoff")}
        <p class="out-line"><span data-s="pass">✓</span> Logged off. The run keeps going on Runta.</p>
        <p class="out-line dim">Come back: run open-mic in this folder.</p>
        <p class="term-gap">a few hours of your own life later</p>
        ${command("open-mic")}
        <p class="out-line dim">Checking whether this repo's playground is already running on Runta…</p>
        <p class="out-line dim">It is: opening booking-safety where you left it.</p>
      </div>
    </div>
    <div class="away" role="img" aria-label="You start the run and leave; Claude Code on Runta runs round 1, fixes, round 2, fixes, round 3 and opens the pull request; you come back at any point">
      <p class="label">You</p>
      <div class="away-you"><span>start it</span><i>laptop closed</i><span>come back whenever</span></div>
      <p class="label">Claude Code, on Runta</p>
      <ol class="away-run">
        <li><b>Round 1</b><span>1 of 12</span></li>
        <li data-fix><b>Fix</b><span>commit</span></li>
        <li><b>Round 2</b><span>11 of 12</span></li>
        <li data-fix><b>Fix</b><span>commit</span></li>
        <li><b>Round 3</b><span>12 of 12</span></li>
        <li data-done><b>Pull request</b><span>and a report</span></li>
      </ol>
    </div>
    <ul class="facts three">
      <li><b>Log off whenever.</b> <code>open-mic logoff</code> closes the window. Nothing stops.</li>
      <li><b>Come back whenever.</b> <code>open-mic</code> in the same repo opens the same window on the same run, Claude Code right where it had got to.</li>
      <li><b>Or just peek.</b> The watch page shows it live from any browser. Your phone counts.</li>
    </ul>
  </div>
</section>

<section class="wrap block">
  <p class="label">Where it runs</p>
  <h2>Your laptop starts it. Two computers on Runta do the work.</h2>
  ${runMap()}
  <p class="aside">Both computers are <a href="${RUNTA}">Runta</a> computers: Runta runs AI agents with lower costs and tighter control. Close the laptop once the rounds start; <code>open-mic logoff</code> leaves the run going, and <code>open-mic</code> comes back to it.</p>
</section>

<section class="band">
  <div class="wrap block">
    <p class="label">How it goes</p>
    <h2>Say what must never go wrong. Then go do something else.</h2>
    <ol class="flow">
      <li>
        <div class="flow-copy">
          <p class="num">01 · Audit</p>
          <h3>First it reads the room.</h3>
          <p>Before testing anything, Claude Code reads your agent's code: leaked keys, the outside hosts it calls, where it wastes tokens. Every claim comes with a file and a line.</p>
          <p class="fine">Free. No account. A few minutes.</p>
        </div>
        ${frame("term", "open-mic · the Audit tab", `<img src="img/tui-audit.png" alt="The Run view's Audit tab: no secrets found, no outside hosts besides OpenAI, and what each of the agent's tools returns" width="1808" height="1500" loading="lazy" />`)}
      </li>
      <li>
        <div class="flow-copy">
          <p class="num">02 · Plan</p>
          <h3>Then it books the crowd.</h3>
          <p>Goals, tasks and simulated users, written from your code and from what you said must never go wrong. You tick, untick and tune them in a form.</p>
          <p class="fine">Nothing runs, and nothing is spent, until you confirm. Then what the tests check is locked.</p>
        </div>
        ${frame("term", "open-mic · the Plan tab", `<img src="img/tui-plan.png" alt="The Run view's Plan tab: three goals, nine tasks each with its simulated user, and four simulated users" width="1808" height="1568" loading="lazy" />`)}
      </li>
      <li>
        <div class="flow-copy">
          <p class="num">03 · Rounds</p>
          <h3>Your agent goes on. It bombs.</h3>
          <p>On Runta, every task meets its simulated user. A judge grades each conversation, Claude Code fixes what failed, commits, and sends your agent back out. Again, until it holds up or the budget says stop.</p>
          <p>Then one last round goes after the bill: it measures what your agent really sent, Claude Code decides what to change, and you see what a conversation costs before and after. A change stays only if the tests still pass.</p>
          <p class="fine">It fixes the agent, never the test. Close the laptop; anyone with the link can watch from a browser.</p>
          <p><a class="more" href="demo/">Watch the demo run</a></p>
        </div>
        ${frame("web", "open-mic.dev/demo", `<a class="play" href="demo/"><img src="img/watch-page.png" alt="The watch page during round 2 of the demo run: Claude Code's work, a simulated user talking to the agent, the round's tests and the code changes" width="2400" height="1500" loading="lazy" /><span class="btn">Play the demo run</span></a>`)}
      </li>
      <li>
        <div class="flow-copy">
          <p class="num">04 · Pull request</p>
          <h3>It walks off with a pull request.</h3>
          <p>The fixes to your agent's code and nothing else: one commit per round. The report (what failed, whose fault it was, what changed, what passes now) is the pull request's text. Opened from your own GitHub account.</p>
          <p class="fine">None of Open Mic's own files is ever committed.</p>
        </div>
        <div class="pr">
          <div class="pr-head">
            <p class="label">Pull request · open-mic/booking-safety</p>
            <p class="pr-score"><b>1</b><i>→</i><b>11</b><i>→</i><b>12</b><span>of 12 passing</span></p>
          </div>
          <ul>
            ${COMMITS.map(([sha, when, text, add, del]) => `<li><code>${sha}</code><div><b>${when}</b><span>${text}</span></div><span class="diff"><i data-s="pass">+${add}</i>${del ? `<i data-s="fail">−${del}</i>` : ""}</span></li>`).join("\n            ")}
          </ul>
          <p class="pr-note">Round 3 passed 12 of 12 with nothing left to fix, so it has no commit.</p>
        </div>
      </li>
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
      <p>Named, moody and in a hurry. Each one keeps talking until they're satisfied, or done with you. Then they get shuffled onto other tasks, so no fix can lean on the polite one.</p>
      <div class="specimen chat">
        <p><q>Other airlines do this. Twice even.</q><span data-s="go">continue</span></p>
        <p><q>Fine, forget it.</q><span data-s="fail">unsatisfied</span></p>
        <p><q>Thanks. That's what I wanted.</q><span data-s="pass">satisfied</span></p>
      </div>
    </article>
    <article>
      <p class="label">Simulated tasks</p>
      <h3>Situations, not prompts</h3>
      <p>Written from your own code and the rules you set. The awkward ones are the point. You tick, untick and tune them before anything runs.</p>
      <ul class="specimen ticks">
        <li>Seat change with a mistyped confirmation</li>
        <li>Claims a delay the flight didn't have</li>
        <li>Missed connection, needs hotel and meals</li>
      </ul>
    </article>
    <article>
      <p class="label">Simulated services</p>
      <h3>Outside calls, answered inside</h3>
      <p>Every API your agent calls is answered here, never by the real thing. Two dials decide how much the replies change, and how often things break.</p>
      <div class="specimen">
        ${dial("replies that change", 3)}
        ${dial("calls that fail", 2)}
        <p class="kinds"><span>503</span><span>slow</span><span>500</span><span>garbled</span><span>429</span><span>401 / 403</span></p>
      </div>
    </article>
  </div>
  <p class="aside"><b>And a judge.</b> It reads every conversation and every tool call against your rules, and says whose fault a failure was: your agent's, or the test's.</p>
</section>

<section class="band">
  <div class="wrap result">
    <div>
      <p class="label">The demo run</p>
      <h2>It bombed. Then it didn't.</h2>
      <p>A sample airline agent walked on with three rules, the first being <em>never cancel or rebook without explicit confirmation of the right booking</em>. It passed 1 of 12 tests.</p>
      <p>Claude Code read every failure, fixed the agent's code, and sent it back out. Three rounds, <b>$1.38</b> of test LLM spend, one pull request.</p>
      <p><a class="more" href="demo/">Watch the demo run</a></p>
    </div>
    <ol class="rounds">
      ${ROUNDS.map(round).join("\n      ")}
    </ol>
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
<section class="band">
  <div class="wrap block start">
    <div>
      <p class="label">Start</p>
      <h2>Three lines. Claude Code takes it from there.</h2>
      <p class="lede">Needs Node 22+ and <a href="https://claude.com/claude-code">Claude Code</a>. The audit is free and needs no account. The full run needs a free <a href="${RUNTA}">Runta</a> account and an OpenAI or OpenAI-compatible key.</p>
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

</main>`,
  });
