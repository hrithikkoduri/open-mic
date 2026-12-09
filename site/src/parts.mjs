// Pieces more than one page uses.
import { RUNTA, RUNTA_GITHUB } from "./layout.mjs";
import { claudeLogo, githubLogo, runtaLogo } from "./logos.mjs";

/**
 * The architecture: your laptop, the two computers on Runta, GitHub. Stacks on a narrow screen. `root` is the way
 * back to the site's top from the page it is on.
 */
export const runMap = (root = "") => `<div class="map">
    <div class="box">
      <p class="label who">${claudeLogo()}<span>1 · Your laptop</span></p>
      <p>Your own Claude Code, with the Open Mic plugin. The audit, the plan and the sign-in happen here.</p>
    </div>
    <p class="hop">Claude Code moves here</p>
    <div class="box runta">
      <p class="label who">${runtaLogo(root)}<span>2 · <a href="${RUNTA}">Runta</a></span><a class="tag" href="${RUNTA_GITHUB}">@runta-dev<span aria-hidden="true"> ↗</span></a></p>
      <div class="box inner">
        <p class="label who">${claudeLogo()}<span>Playground computer</span></p>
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
      <p class="label who">${githubLogo()}<span>3 · GitHub</span></p>
      <p>A branch with one commit per round of fixes, and a pull request from your account.</p>
    </div>
  </div>`;
