// How the tests did on each measure: across a round, one square a test, and for one test, what was found.
import { useState } from "react";
import { MEASURES, warnings, type MeasureId, type Scored } from "@open-mic/core";
import { Face } from "@watch/face.tsx";
import { BLAME } from "@watch/panes/thread.ts";
import { scoreOf, type PairView, type RoundView } from "@watch/view.ts";
import { Check, Cross, Warn } from "./icons.tsx";

const squareOf = (s: Scored | undefined) => (!s ? "" : s.ok ? "passed" : s.say === "must" ? "failed" : s.say === "warn" ? "warned" : "noted");

/** Across a round, in the tests' order; a square opens its test. Nothing for a run from before there were measures. */
export function ScoreRows({ round, onOpen }: { round: RoundView; onOpen(key: string): void }) {
  // Only tests that are over: a replayed run knows every result from the start.
  const scored = (p: PairView) => (p.status === "passed" || p.status === "failed" ? p.pair.score : undefined);
  const got = new Set(round.pairs.flatMap((p) => scored(p)?.map((s) => s.id) ?? []));
  if (!got.size) return null;
  return (
    <section className="goals measures">
      <div className="eyebrow">How every test did</div>
      <ul>
        {(Object.keys(MEASURES) as MeasureId[])
          .filter((id) => got.has(id))
          .map((id) => {
            const row = round.pairs.map((p) => ({ p, s: scored(p)?.find((s) => s.id === id) }));
            return (
              <li key={id}>
                <span className="goal-text">{MEASURES[id].name}</span>
                <span className="goal-pips">
                  {row.map(({ p, s }) => (
                    <button
                      key={p.key}
                      className={squareOf(s)}
                      disabled={!s}
                      title={s ? `${p.title}: ${s.text}` : p.title}
                      aria-label={s ? `${p.title}: ${s.text}` : p.title}
                      onClick={() => onOpen(p.key)}
                    />
                  ))}
                </span>
                <span className="goal-count">
                  {row.filter(({ s }) => s?.ok).length} of {row.filter(({ s }) => s).length}
                </span>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function Rules({ checks }: { checks: NonNullable<PairView["pair"]["checks"]> }) {
  return (
    <ul className="checks">
      {checks.map((c, i) => (
        <li key={i} className={c.status}>
          <span>{c.status === "met" ? <Check size={12} /> : c.status === "not_met" ? <Cross size={12} /> : "–"}</span>
          <div>
            <b>{c.rule}</b>
            {c.status !== "met" && <em>{c.why}</em>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One test: the result in a line, then each measure and what was found. onSee goes to the moment it is about. */
export function ScoreCard({ p, onSee }: { p: PairView; onSee(id: MeasureId): void }) {
  const passed = p.status === "passed";
  const score = scoreOf(p.pair);
  const checks = p.pair.checks;
  const brokeRule = checks?.some((c) => c.status !== "met");
  const [rules, setRules] = useState(Boolean(brokeRule));
  const warned = warnings(score).length;
  return (
    <section className={`verdict scorecard ${p.status}`}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>
          {passed ? "Passed" : "Didn't pass"}
          {warned > 0 && <span>, with {warned === 1 ? "a warning" : `${warned} warnings`}</span>}
        </b>
        {!passed && p.pair.blame && p.pair.blame !== "agent" && <span className="chip">{BLAME[p.pair.blame] ?? p.pair.blame}</span>}
      </div>
      <ul className="score-rows">
        {score.map((s) => (
          <li key={s.id} className={s.ok || s.say === "show" ? (s.say === "show" ? "aside-row" : "ok") : s.say}>
            <span className="score-mark">
              {s.id === "happy" && s.say === "show" ? <Face person={p.person} size={18} /> : s.ok ? <Check size={13} /> : s.say === "must" ? <Cross size={13} /> : <Warn size={13} />}
            </span>
            <div>
              <b>{MEASURES[s.id].name}</b>
              <em>{s.text}</em>
              {s.id === "job" && rules && checks && <Rules checks={checks} />}
            </div>
            {s.id === "job" && checks ? (
              <button className="btn small" aria-expanded={rules} onClick={() => setRules((r) => !r)}>
                {rules ? "Hide rules" : "Rules"}
              </button>
            ) : s.at !== undefined && !s.ok ? (
              <button className="btn small" onClick={() => onSee(s.id)}>
                See it
              </button>
            ) : (
              <span className="by">{s.say === "show" ? "Doesn't count" : MEASURES[s.id].by}</span>
            )}
          </li>
        ))}
      </ul>
      {p.pair.test_problem && <p className="test-problem">The test itself: {p.pair.test_problem}</p>}
    </section>
  );
}
