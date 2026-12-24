// The badge in the corner, and why Runta: pointing at it says what a test relies on it for. open-mic.dev shows the same
// (site/src/layout.mjs).
import { openInBrowser } from "./live.ts";
import { RuntaLogo } from "./logos.tsx";

const RUNTA = "https://runta.com";
const WHY = [
  ["A computer of its own", "Your agent never runs on your Mac."],
  ["Nothing gets out", "It can only reach its AI model."],
  ["Keys it can't leak", "Runta adds them as each request leaves."],
  ["It keeps going", "Close your laptop, the tests carry on."],
];

export function PoweredByRunta() {
  return (
    <span className="runta">
      <span className="runta-why" id="why-runta">
        <span>
          <b>Why Open Mic runs on Runta</b>
          <span>To see an agent break, you need a safe place for it to break in.</span>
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
