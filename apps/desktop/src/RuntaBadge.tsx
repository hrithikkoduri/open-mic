// The badge in the corner, and what Runta is: pointing at it says what a test gets from it. open-mic.dev shows the same
// (site/src/layout.mjs).
import { openInBrowser } from "./live.ts";
import { RuntaLogo } from "./logos.tsx";

const RUNTA = "https://runta.com";
const WHY = [
  ["A computer that stays", "Files and progress are always there."],
  ["Runs for hours", "Even with your laptop closed."],
  ["Sleeps when idle", "You only pay for storage."],
  ["Safe to break things in", "Locked network, no keys inside."],
];

export function PoweredByRunta() {
  return (
    <span className="runta">
      <span className="runta-why" id="why-runta">
        <span>
          <b>Persistent runtimes for AI agents</b>
          <dl>
            {WHY.map(([what, why]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{why}</dd>
              </div>
            ))}
          </dl>
          <button className="link" onClick={() => openInBrowser(RUNTA)}>
            Start free on Runta ↗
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
