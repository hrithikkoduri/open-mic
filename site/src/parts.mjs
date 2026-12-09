// Pieces more than one page uses.

/** Where a run happens: your laptop, the two computers on Runta, GitHub. Stacks on a narrow screen. */
export const runMap = () => `<div class="map" role="img" aria-label="Your laptop hands the run to two computers on Runta, which end in a pull request on GitHub">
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
  </div>`;
