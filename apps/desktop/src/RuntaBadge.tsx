// The badge in the corner, and what Runta is: pointing at it says what a test gets from it. open-mic.dev shows the same
// (site/src/layout.mjs).
import { openInBrowser } from "./live.ts";
import { RuntaLogo } from "./logos.tsx";

const RUNTA = "https://runta.com";
const WHY = [
  ["Runs for hours", "Round after round, with your laptop closed."],
  ["Sleeps when idle", "Wakes with everything in place. Asleep, you only pay for storage."],
  ["Safe to break things in", "Your agent only reaches its AI model, and never holds your keys."],
];

export function PoweredByRunta() {
  return (
    <span className="runta">
      <span className="runta-why" id="why-runta">
        <span>
          <b>Persistent runtimes for AI agents</b>
          <span>Not a throwaway sandbox. On Runta, every agent gets a computer that stays, with its files and progress.</span>
          <dl>
            {WHY.map(([what, why]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{why}</dd>
              </div>
            ))}
          </dl>
          <button className="link" onClick={() => openInBrowser(RUNTA)}>
            Start free on Runta
          </button>
        </span>
      </span>
      <button className="runta-badge" onClick={() => openInBrowser(RUNTA)} aria-describedby="why-runta">
        <RuntaLogo size={15} />
        <span>
          Powered by <b>Runta</b>
        </span>
      </button>
    </span>
  );
}
