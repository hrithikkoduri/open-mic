// Under the hood: one diagram of every moving part of a run and what Runta does for each, wired together.
// Facts from the code: pairs (packages/core/src/sampling.ts), the network lock and key swap (packages/runta/src/network.ts),
// the counting proxy (packages/runta/src/counting-proxy.ts), the secret sweep (packages/mcp/src/audit/secrets.ts), the
// Runta token's scope (packages/runta/src/playground-computer.ts) and the watch page's port (packages/runta/src/progress-link.ts).
import { RUNTA } from "./layout.mjs";
import { claudeLogo, githubLogo, runtaLogo } from "./logos.mjs";

/** One moving part: a name and, in a line or two, what it does. */
const tile = (name, what, logo = "") => `<li class="tile"><b>${logo}${name}</b><span>${what}</span></li>`;
/** A labelled wire between two parts of the diagram. */
const wire = (label, dir) => `<p class="wire" data-dir="${dir}"><span>${label}</span><i aria-hidden="true"></i></p>`;

export const underTheHood = () => `<section class="wrap block hood">
  <p class="label">Under the hood</p>
  <h2>Every moving part, and what Runta does for each.</h2>

  <div class="hood-map" role="img" aria-label="Your laptop audits, plans and stores keys, then Claude Code moves to Runta. On Runta, the playground computer runs Claude Code, the runner, the simulated users, the judge and the watch page; the agent computer runs your agent behind a harness, with a counting proxy and a simulated service. Runta's platform services hold the keys, lock the network and serve the watch page. Out go model requests to the LLMs and the pull request to GitHub; real services are never reached.">
    <div class="hm-laptop box">
      <p class="label who">${claudeLogo()}<span>Your laptop</span><em>your Claude Code + the Open Mic plugin</em></p>
      <ul class="tiles three">
        ${tile("Audit", "A secret sweep of the code and its whole git history, masked. The hosts it calls. Token waste.")}
        ${tile("Plan", "Goals, tasks, simulated users and services. Nothing runs until you confirm.")}
        ${tile("Keys", "Typed into a hidden prompt, checked, then stored as Runta secrets.")}
      </ul>
    </div>

    ${wire("Claude Code moves to Runta, conversation and all", "down")}

    <div class="hm-runta box runta">
      <p class="label who">${runtaLogo()}<span><a href="${RUNTA}">Runta</a></span><em>two computers per playground</em></p>
      <div class="hm-pair">
        <div class="box inner">
          <p class="label">Playground computer</p>
          <ul class="tiles">
            ${tile("Claude Code", "Reads each failure, fixes your agent's code, one commit a round.", claudeLogo())}
            ${tile("Runner", "Deals pairs from the plan's seed: each task with its own user, plus 3 shuffled pairs a round, never repeated.")}
            ${tile("Simulated users", "A cheap LLM plays each person. After every reply: continue, satisfied or unsatisfied.")}
            ${tile("Judge", "Reads the turns, tool steps and service calls. Rule by rule, then whose fault.")}
            ${tile("Watch page", "The run, live, behind a secret link.")}
          </ul>
        </div>
        ${wire("each turn", "both")}
        <div class="box inner">
          <p class="label">Agent computer · locked down</p>
          <ul class="tiles">
            ${tile("Harness + adapter", "Hands each message to your agent and brings its reply back.")}
            ${tile("Your agent", "Installed from your repo. Its key is a placeholder, never the real one.")}
            ${tile("Counting proxy", "Counts and prices every LLM call. At 100% of the budget the run stops.")}
            ${tile("Simulated service", "Answers every outside call: a pinned reply, a recorded one, or one written from the task's facts. Dials add changed replies and failures.")}
          </ul>
        </div>
      </div>
      <div class="hm-platform">
        <p class="label">Platform services <em>run by Runta</em></p>
        <ul class="tiles six">
          ${tile("Secrets", "Real keys added at the gateway, on the way out", runtaLogo())}
          ${tile("Egress allowlist", "The agent computer reaches its LLM hosts only", runtaLogo())}
          ${tile("Scoped access", "The playground's token reaches its own agent computer only", runtaLogo())}
          ${tile("Token saving", "Off for the rounds; an opt-in check measures it", runtaLogo())}
          ${tile("Public port", "Serves the watch page", runtaLogo())}
          ${tile("SSH", "Your window into Claude Code there", runtaLogo())}
        </ul>
      </div>
    </div>

    <div class="hm-out">
      <div class="hm-leg">
        ${wire("model requests, the key added", "right")}
        <div class="box"><p class="label">The LLMs</p><p>Your agent's, the simulated users' and the judge's. Every call leaves through the gateway.</p></div>
      </div>
      <div class="hm-leg">
        ${wire("branch and pull request", "right")}
        <div class="box"><p class="label who">${githubLogo()}<span>GitHub</span></p><p>One commit a round, opened from your account.</p></div>
      </div>
      <div class="hm-leg" data-blocked>
        ${wire("blocked", "right")}
        <div class="box"><p class="label">Real services and the web</p><p>Never reached during a test. The simulated service answers instead.</p></div>
      </div>
    </div>
  </div>
  <p class="aside">Dashed is Runta. Neither computer holds a real key, can reach your laptop, or can touch the rest of your Runta account.</p>
</section>`;
