// How a finished test did: the result, then each measure it was scored on and what was found, the judge's rules under the
// first. Or, for one that could not run, why not.
import { useState } from "react";
import { MEASURES, warnings, type MeasureId, type Scored } from "@open-mic/core";
import { Check, Cross, Face } from "../face.tsx";
import { inline } from "../md.tsx";
import { scoreOf, type PairView } from "../view.ts";
import { BLAME } from "./thread.ts";

/** What went wrong, on the very line it is about. */
export const Flag = ({ miss }: { miss: Scored }) => (
  <span className="flag" data-say={miss.say} data-measure={miss.id}>
    {miss.text}
  </span>
);

const Bang = () => <b className="bang">!</b>;

function Rules({ checks }: { checks: NonNullable<PairView["pair"]["checks"]> }) {
  return (
    <ul className="checks">
      {checks.map((c, i) => (
        <li key={i} data-status={c.status} title={c.why}>
          <span className="check-mark">{c.status === "met" ? <Check /> : c.status === "not_met" ? <Cross /> : <Bang />}</span>
          <span>
            {c.rule}
            {c.status !== "met" && <em>{c.status === "untestable" ? `Couldn't be judged: ${c.why}` : c.why}</em>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** onSee goes to the moment a measure is about. */
export function Verdict({ view, onSee }: { view: PairView; onSee(id: MeasureId): void }) {
  const { pair } = view;
  const passed = view.status === "passed";
  const score = scoreOf(pair);
  const warned = warnings(score).length;
  const [rules, setRules] = useState(Boolean(pair.checks?.some((c) => c.status !== "met")));
  const [evidence, setEvidence] = useState(false);
  return (
    <div className="verdict" data-pass={passed}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>{passed ? "Passed" : "Didn't pass"}</b>
        {warned > 0 && <span className="verdict-warned">with {warned === 1 ? "a warning" : `${warned} warnings`}</span>}
        {!passed && pair.blame && pair.blame !== "agent" && <span className="blame">{BLAME[pair.blame] ?? pair.blame}</span>}
      </div>
      <ul className="score">
        {score.map((s) => (
          <li key={s.id} data-state={s.say === "show" ? "aside" : s.ok ? "ok" : s.say}>
            <span className="score-mark">{s.id === "happy" ? <Face person={view.person} size={18} /> : s.ok ? <Check /> : s.say === "must" ? <Cross /> : <Bang />}</span>
            <div>
              <b>{MEASURES[s.id].name}</b>
              <span>{inline(s.text)}</span>
              {s.id === "job" && rules && pair.checks && <Rules checks={pair.checks} />}
            </div>
            {s.id === "job" && pair.checks ? (
              <button type="button" className="linkish" aria-expanded={rules} onClick={() => setRules(!rules)}>
                {rules ? "Hide the rules" : "Rules"}
              </button>
            ) : s.at !== undefined && !s.ok ? (
              <button type="button" className="linkish" onClick={() => onSee(s.id)}>
                See it
              </button>
            ) : (
              <span className="by">{s.say === "show" ? "Doesn't count" : MEASURES[s.id].by}</span>
            )}
          </li>
        ))}
      </ul>
      {pair.test_problem && <p className="test-problem">The test itself: {inline(pair.test_problem)}</p>}
      {pair.evidence?.length ? (
        <>
          <button type="button" className="linkish" onClick={() => setEvidence(!evidence)}>
            {evidence ? "Hide the evidence" : `Show the evidence (${pair.evidence.length})`}
          </button>
          {evidence && (
            <ul className="evidence">
              {pair.evidence.map((q, i) => (
                <li key={i}>{inline(q.replace(/^"|"$/g, ""))}</li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}

/** Why a test could not run, in plain words; the error itself is one click away. */
const whyBroke = (error: string) =>
  /^(Claude Code|Codex):.*(\blimit\b)/is.test(error)
    ? "The plan the simulated users and the judge run on has reached its limit for now. Run the round again once it resets."
    : /^(Claude Code|Codex):.*(log ?in|sign ?in|api key|authentic|unauthorized)/is.test(error)
      ? "The coding agent that plays the simulated users and the judge is signed out. Sign it in again, then run the round again."
      : /credit|quota|billing|\b402\b/i.test(error)
        ? "The LLM account that pays for the simulated users and the judge has no credit left. Add credit there, then run the round again."
        : /\b(408|429|500|502|503|504|529)\b|overloaded|rate.?limit/i.test(error)
          ? "The LLM provider was overloaded or turning calls away when the simulated user or the judge needed it."
          : /timed? ?out/i.test(error)
            ? "Something on our side took too long to answer."
            : "Something on our side broke before the test could finish.";

export function Broke({ view }: { view: PairView }) {
  const [open, setOpen] = useState(false);
  const error = view.pair.reason ?? "";
  return (
    <div className="verdict" data-broke>
      <div className="verdict-head">
        <b className="bang">!</b>
        <b>Couldn't run</b>
        <span className="by">not your agent's result</span>
      </div>
      <p>{whyBroke(error)} It doesn't count for or against your agent.</p>
      {error && (
        <>
          <button type="button" className="linkish" onClick={() => setOpen(!open)}>
            {open ? "Hide the error" : "Show the error"}
          </button>
          {open && <pre className="broke-error">{error}</pre>}
        </>
      )}
    </div>
  );
}
