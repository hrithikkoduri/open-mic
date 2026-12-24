// Under the hood: one diagram of every moving part of a run, wired together. The agent computer is opened up: the
// counting proxy and the simulated service are ours, and the diagram shows how each works, step by step.
// Facts from the code: pairs (packages/core/src/sampling.ts); the simulated service's order and faults
// (packages/harness/src/fake-service.ts); the proxy (packages/harness/src/llm-proxy.ts, packages/runta/src/counting-proxy.ts);
// the budget cut (packages/runta/src/harness-link.ts); prices (packages/core/src/prices.ts); the network lock and key swap
// (packages/runta/src/network.ts); the secret sweep (packages/mcp/src/audit/secrets.ts); the Runta token's scope
// (packages/runta/src/playground-computer.ts); the watch page's port (packages/runta/src/progress-link.ts).
import { RUNTA } from "./layout.mjs";
import { claudeLogo, githubLogo, runtaLogo } from "./logos.mjs";

/** One moving part: a name and, in a line or two, what it does. */
const tile = (name, what, logo = "") => `<li class="tile"><b>${logo}${name}</b><span>${what}</span></li>`;
/** A labelled wire between two parts of the diagram. */
const wire = (label, dir) => `<p class="wire" data-dir="${dir}"><span>${label}</span><i aria-hidden="true"></i></p>`;
/** A step inside one of our own mechanisms. */
const step = (name, what, extra = "") => `<li><b>${name}</b><span>${what}</span>${extra}</li>`;
/** A plan dial, drawn as the plan form draws it. */
const dial = (label, tenths) => `<div class="dial"><span>${label}</span><span class="track" aria-hidden="true">${"<i data-on></i>".repeat(tenths)}${"<i></i>".repeat(10 - tenths)}</span><b>${tenths * 10}%</b></div>`;
const FAULTS = ["503 down", "slow", "500", "garbled body", "429 retry-after", "401 / 403 refused"];

const simulatedService = () => `<div class="mech">
              <p class="mech-name">Simulated service <em>every outside call</em></p>
              <div class="mech-dials">
                ${dial("calls that fail", 2)}
                ${dial("replies that change", 3)}
              </div>
              <ol class="steps">
                ${step("A planted failure?", "The first dial's share of calls fail on purpose, as one of:", `<p class="kinds">${FAULTS.map((f) => `<span>${f}</span>`).join("")}</p>`)}
                ${step("A pinned reply", "One you fixed in the plan, for that method and path.")}
                ${step("A recorded reply", "Replayed from an earlier round, so rounds compare. The second dial writes that share anew.")}
                ${step("A written reply", "A cheap LLM writes it from the service's brief and the task's facts. Recorded for next time.")}
              </ol>
              <p class="mech-foot">No brief: a 501. Every call is logged, and the judge is told which failures were planted.</p>
            </div>`;

const countingProxy = () => `<div class="mech">
              <p class="mech-name">Counting proxy <em>every LLM call</em></p>
              <ol class="steps">
                ${step("Catches it", "The LLM hosts point here, whatever SDK or base URL your agent uses.")}
                ${step("Opens it", "Answers TLS with its own certificate, trusted on this computer only.")}
                ${step("Counts it", "The provider's own token counts: in, cached, out.")}
                ${step("Prices it", "From a dated price list. A model with no price, no run.")}
                ${step("Keeps it", "Each request, never a key, so the token round can find what's paid for twice.")}
              </ol>
              <p class="mech-foot">Budget: a warning at 80%. At 100% the agent computer's route to its LLM is cut, and the run stops.</p>
            </div>`;

export const underTheHood = () => `<section class="wrap block hood">
  <p class="label">Under the hood</p>
  <h2>Every moving part, and what Runta does for each.</h2>

  <div class="hood-map" role="img" aria-label="Your laptop audits, plans and stores keys, then Claude Code moves to Runta. The playground computer runs Claude Code, the runner, the simulated users, the judge and the watch page. The agent computer runs your agent: its LLM calls go through the counting proxy, which counts, prices and keeps each one; its outside calls go to the simulated service, which plants failures, then answers with a pinned, recorded or written reply. Runta holds the keys, locks the network and serves the watch page. Out go model requests to the LLMs and the pull request to GitHub; real services are never reached.">
    <div class="hm-laptop box">
      <p class="label who">${claudeLogo()}<span>Your laptop</span><em>your Claude Code + the Open Mic plugin</em></p>
      <ul class="tiles three">
        ${tile("Audit", "A secret sweep of the code and its whole git history, masked. The hosts it calls. Token waste.")}
        ${tile("Plan", "Goals, tasks, simulated users, services and the dials. Nothing runs until you confirm.")}
        ${tile("Keys", "Typed into a hidden prompt, checked, then stored as Runta secrets.")}
      </ul>
    </div>

    ${wire("Claude Code moves to Runta, conversation and all", "down")}

    <div class="hm-runta box runta">
      <p class="label who">${runtaLogo("../")}<span><a href="${RUNTA}">Runta</a></span><em>two computers per playground</em></p>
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
        <div class="box inner hm-agent">
          <p class="label">Agent computer · locked down</p>
          <ul class="tiles">
            <li class="tile hm-agent-tile"><b>Harness + adapter <i aria-hidden="true">→</i> Your agent</b><span>The harness hands each message to your agent through the adapter, and brings its reply back. Your agent is installed from your repo; its key is a placeholder.</span></li>
          </ul>
          <div class="hm-lanes">
            <div>
              ${wire("your agent's LLM calls", "down")}
              ${countingProxy()}
            </div>
            <div>
              ${wire("your agent's outside calls", "down")}
              ${simulatedService()}
            </div>
          </div>
        </div>
      </div>
      <div class="hm-platform">
        <p class="label">Run by Runta</p>
        <ul class="tiles five">
          ${tile("Secrets", "Real keys added at the gateway as a request leaves", runtaLogo("../"))}
          ${tile("Egress allowlist", "The agent computer reaches its LLM hosts only", runtaLogo("../"))}
          ${tile("Scoped access", "The playground's token reaches its own agent computer only", runtaLogo("../"))}
          ${tile("Public port", "Serves the watch page", runtaLogo("../"))}
          ${tile("SSH", "Your window into Claude Code there", runtaLogo("../"))}
        </ul>
      </div>
    </div>

    <div class="hm-out">
      <div class="hm-leg">
        ${wire("model requests, the key added", "down")}
        <div class="box"><p class="label">The LLMs</p><p>Your agent's, the simulated users' and the judge's. Every call leaves through the gateway.</p></div>
      </div>
      <div class="hm-leg">
        ${wire("branch and pull request", "down")}
        <div class="box"><p class="label who">${githubLogo()}<span>GitHub</span></p><p>One commit a round, opened from your account.</p></div>
      </div>
      <div class="hm-leg" data-blocked>
        ${wire("blocked", "down")}
        <div class="box"><p class="label">Real services and the web</p><p>Never reached during a test. The simulated service answers instead.</p></div>
      </div>
    </div>
  </div>
  <p class="aside">Dashed is Runta. Neither computer holds a real key, can reach your laptop, or can touch the rest of your Runta account.</p>
</section>`;
