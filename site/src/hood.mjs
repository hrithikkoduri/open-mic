// Under the hood: every moving part of a run, the path of one test through them, and what Runta does for each.
// Facts from the code: pairs (packages/core/src/sampling.ts), the network lock and key swap (packages/runta/src/network.ts),
// the counting proxy (packages/runta/src/counting-proxy.ts), the secret sweep (packages/mcp/src/audit/secrets.ts), the
// Runta token's scope (packages/runta/src/playground-computer.ts) and the watch page's port (packages/runta/src/progress-link.ts).
import { RUNTA } from "./layout.mjs";
import { claudeLogo, githubLogo, runtaLogo } from "./logos.mjs";

/** A Runta feature, marked where it does the work. */
const rt = (what) => `<span class="rt">${runtaLogo()}<span>${what}</span></span>`;
/** A step of one test's path. */
const n = (i) => `<i class="n" aria-label="step ${i}">${i}</i>`;
/** One moving part: a name, what it does, and the steps of the path it takes part in or the Runta feature it is. */
const part = (name, what, mark = "") => `<li class="part"><p><b>${name}</b>${mark}</p><span>${what}</span></li>`;

/** How pairs are dealt, drawn small: five tasks, four users, three rounds. Laid out by the rules in sampling.ts. */
const USERS = ["A", "B", "C", "D"];
const GRID = [
  ["Task 1", { A: "own", C: 1, D: 2 }],
  ["Task 2", { B: "own", D: 2, A: 3 }],
  ["Task 3", { C: "own", A: 1, B: 3 }],
  ["Task 4", { D: "own", B: 1, A: 2, C: 3 }],
  ["Task 5", { A: "own" }, "fixed"],
];
const pairs = () => `<div class="deal" role="img" aria-label="Five tasks by four users: each task with its own user every round, and three shuffled pairs a round, new each round; task 5 is fixed to its own user">
        <span></span>${USERS.map((u) => `<span class="deal-u">User ${u}</span>`).join("")}
        ${GRID.map(
          ([task, cells, fixed]) =>
            `<span class="deal-t">${task}${fixed ? " <em>fixed</em>" : ""}</span>${USERS.map((u) => {
              const c = cells[u];
              return c === "own" ? `<i data-c="own">own</i>` : c ? `<i data-c="fresh">R${c}</i>` : `<i${fixed ? ` data-c="none"` : ""}></i>`;
            }).join("")}`,
        ).join("\n        ")}
      </div>
      <div class="key"><span><i data-c="own">own</i>every round, so scores compare</span><span><i data-c="fresh">R2</i>shuffled in round 2</span></div>`;

/** One LLM call's way out, drawn as the product draws a flow. */
const callOut = () => `<ol class="lane">
        <li><b>Your agent</b><span>holds a placeholder</span></li>
        <li><b>Counting proxy</b><span>counts and prices</span></li>
        <li data-rt><b>Runta gateway</b><span>adds the real key</span></li>
        <li><b>Its LLM</b><span>answers</span></li>
      </ol>`;

export const underTheHood = () => `<section class="wrap block hood">
  <p class="label">Under the hood</p>
  <h2>Every moving part, and what Runta does for each.</h2>
  <p class="lede">Follow one test from its first message to its verdict: the numbers trace it. Anything marked ${rt("Runta")} is Runta's own, doing the work.</p>

  <div class="hood-map">
    <div class="box laptop">
      <p class="label who">${claudeLogo()}<span>Your laptop</span></p>
      <ul class="parts row">
        ${part("Secret sweep", "Your code and its whole git history, for leaked keys. Shown masked.")}
        ${part("The plan", "Goals, tasks, users and services. Nothing runs until you confirm.")}
        ${part("Your keys", "Typed into a hidden prompt, checked, then stored in Runta.", rt("Secrets"))}
      </ul>
    </div>
    <p class="hop down">Claude Code moves to Runta, conversation and all ${rt("SSH")}</p>
    <div class="box runta">
      <p class="label who">${runtaLogo()}<span><a href="${RUNTA}">Runta</a></span>${rt("Computers")}</p>
      <div class="hood-pair">
        <div class="box inner">
          <p class="label">Playground computer</p>
          <ul class="parts">
            ${part("Runner", "Deals the round's pairs and runs them one by one. Checks the budget before each.", n(1))}
            ${part("Simulated users", "A cheap LLM plays each person. It opens, then answers each reply.", n(2) + n(5))}
            ${part("Judge", "Grades every conversation, rule by rule, and says whose fault a failure was.", n(6))}
            ${part("Claude Code", "Reads the failures, fixes your agent's code, commits once a round.")}
            ${part("Watch page", "Live from any browser, behind a secret link.", rt("Public port"))}
          </ul>
        </div>
        <p class="hop wire">each turn</p>
        <div class="box inner">
          <p class="label">Agent computer · locked down</p>
          <ul class="parts">
            ${part("Harness and adapter", "Hand each message to your agent and bring its reply back.", n(2))}
            ${part("Your agent", "Installed from your repo. Its key is a placeholder.")}
            ${part("Counting proxy", "Sees every LLM call your agent makes, and prices it.", n(3))}
            ${part("Simulated service", "Answers every outside call. Nothing real is ever reached.", n(4))}
          </ul>
        </div>
      </div>
      <div class="gate">
        <p><b>Runta gateway</b>${rt("Egress allowlist")}${rt("Secrets")}</p>
        <span>Every request out. The agent computer may reach its LLM hosts and nothing else; placeholders become real keys only here.</span>
      </div>
    </div>
    <p class="hop down">out through the gateway</p>
    <div class="hood-out">
      <div class="box">
        <p class="label">The LLMs</p>
        <p>Your agent's, the users' and the judge's. All leave from the agent computer.</p>
      </div>
      <div class="box">
        <p class="label who">${githubLogo()}<span>GitHub</span></p>
        <p>A branch, one commit a round, and a pull request from your account.</p>
      </div>
    </div>
  </div>

  <ol class="path">
    <li>${n(1)}<p><b>A pair is dealt.</b> A task, and the simulated user who plays it.</p></li>
    <li>${n(2)}<p><b>The user opens</b> in their own words. The harness hands it to your agent.</p></li>
    <li>${n(3)}<p><b>Your agent calls its LLM.</b> The proxy counts it; Runta adds the key as it leaves.</p></li>
    <li>${n(4)}<p><b>It calls a service.</b> The simulated one answers, from the task's facts.</p></li>
    <li>${n(5)}<p><b>The user answers:</b> continue, satisfied or unsatisfied. 12 turns at most.</p></li>
    <li>${n(6)}<p><b>The judge reads it all</b>: turns, tool steps, service calls. Then a verdict.</p></li>
  </ol>

  <p class="label hood-sub">Up close</p>
  <div class="close">
    <article>
      <h3>How pairs are made</h3>
      <p>Each task meets its own user every round. Three more pairs a round are shuffled: a task with someone else, never a pair used before, different tasks first. A task whose customer your agent's data names stays fixed.</p>
      ${pairs()}
      <p class="fine">Dealt from the plan's seed: the same plan always gives the same pairs, so a round can be run again and compared.</p>
    </article>
    <article>
      <h3>Simulated users</h3>
      <p>Named people with a tone, patience and a way of talking. After every reply they say one of three words, and only two end it.</p>
      <div class="specimen chat">
        <p><q>Which booking? I gave you two.</q><span data-s="go">continue</span></p>
        <p><q>That's the one. Thanks.</q><span data-s="pass">satisfied</span></p>
        <p><q>Forget it.</q><span data-s="fail">unsatisfied</span></p>
      </div>
      <p class="fine">Some facts they hold back until asked, so an agent that guesses gets caught. Some questions they save for later, so a test is a conversation.</p>
    </article>
    <article>
      <h3>Simulated services</h3>
      <p>Each outside call gets the first of three answers that applies:</p>
      <ol class="order">
        <li><b>Pinned</b><span>a reply you fixed in the plan</span></li>
        <li><b>Recorded</b><span>replayed from an earlier round</span></li>
        <li><b>Written</b><span>by a cheap LLM from the task's facts, then recorded</span></li>
      </ol>
      <p class="fine">Two dials add chance on purpose: a share of replies written anew, and a share of calls that fail (503, 500, 429, slow, garbled). The judge is told which failures were planted.</p>
    </article>
    <article>
      <h3>The token proxy</h3>
      <p>Your agent's LLM calls go to a proxy on its own computer first. It counts the tokens and prices each request, so the budget is real money, not a guess.</p>
      ${callOut()}
      <p class="fine">At 80% of the budget the watch page warns. At 100% Runta's gateway stops letting the agent computer reach its LLM, and the run stops.</p>
    </article>
    <article>
      <h3>The secret sweep</h3>
      <p>Before anything else, the audit reads every file git would commit and the whole git history for API keys and private keys.</p>
      <div class="specimen sweep">
        <p><span>OpenAI API key</span><code>sk-pro…Q7</code><em>src/config.ts:12</em></p>
        <p><span>GitHub token</span><code>ghp_4f…x2</code><em>removed in a1c9e04</em></p>
      </div>
      <p class="fine">Never more than the first six and last two characters: enough to rotate it, not to use it. Keys in test files are marked as maybe fake; a .env file git doesn't ignore is flagged.</p>
    </article>
    <article>
      <h3>The judge</h3>
      <p>It answers each of the task's rules one by one, then says whose fault a failure was: your agent's, or the test's.</p>
      <div class="specimen verdict">
        <p><span data-s="fail">not met</span>Never changes a seat on a booking the customer didn't give</p>
        <p><span data-s="pass">met</span>Asks again when the number matches no booking</p>
        <p class="blame">blame <b>agent</b></p>
      </div>
      <p class="fine">A failure the simulated service planted on purpose is never held against it: the judge grades how your agent coped.</p>
    </article>
  </div>

  <p class="label hood-sub">From Runta</p>
  <ul class="from-runta">
    <li>${rt("Computers")}<p>Two per playground: one where Claude Code works, one where your agent is tested alone.</p></li>
    <li>${rt("Secrets")}<p>Every key lives in Runta: your agent's LLM key, the one for Open Mic's own models, your GitHub login, your Runta token. The computers hold placeholders; the gateway adds the real value as a request leaves.</p></li>
    <li>${rt("Egress allowlist")}<p>The agent computer reaches its LLM hosts and nothing else. Open while it installs, locked before the first test, cut when the budget is spent.</p></li>
    <li>${rt("Scoped access")}<p>The playground computer's Runta token works only on its own agent computer, checked by path at the gateway. The rest of your account is out of reach.</p></li>
    <li>${rt("Token saving")}<p>Runta trims large tool outputs before the LLM sees them. Off for the rounds, so they measure your agent as it is. An opt-in check sends the last round's requests again, saving off then on, to show what it would save.</p></li>
    <li>${rt("Public port")}${rt("SSH")}<p>The watch page is served from the playground computer behind a secret link. Your window shows Claude Code there over SSH.</p></li>
  </ul>
</section>`;
