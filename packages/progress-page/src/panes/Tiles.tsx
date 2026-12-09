// The round's tests, one small box each: who is calling, how they behave, what they want, and how it went. The box
// that is talking now is lit; picking one opens its conversation.
import type { CSSProperties } from "react";
import { Check, Cross, Face } from "../face.tsx";
import type { PairView, RoundView } from "../view.ts";
import { Dots } from "./Pane.tsx";
import { BLAME } from "./thread.ts";

function foot(p: PairView) {
  if (p.status === "queued") return "Waiting to run";
  if (p.status === "judging") return "The judge is reading";
  if (p.status === "passed") return "Passed";
  if (p.status === "broken") return "Couldn't run: not your agent's result";
  // A failure is the agent's unless it says otherwise; only the exceptions need the extra words.
  if (p.status === "failed") return p.pair.blame && p.pair.blame !== "agent" ? `Failed · ${(BLAME[p.pair.blame] ?? p.pair.blame).toLowerCase()}` : "Failed";
  const last = p.turns.findLast((t) => t.role !== "step");
  return last ? last.text.replace(/\*\*/g, "") : "Calling";
}

export function Tiles(props: { rounds: RoundView[]; round?: RoundView; selected?: string; onPick(p: PairView): void; onRound(n: number): void }) {
  const { round } = props;
  return (
    <section className="tiles" data-area="tiles">
      <header className="tiles-bar">
        <b>{round ? `${round.label} tests` : "Tests"}</b>
        {round && (
          <span className="tally">
            <span className="pass">{round.passed} passed</span>
            <span className="fail">{round.failed} failed</span>
            {round.broken > 0 && <span title="Something on our side, or the LLM provider, broke. Not a result.">{round.broken} couldn't run</span>}
            {round.pairs.length - round.done > 0 && <span>{round.pairs.length - round.done} to go</span>}
            {round.measuring && (
              <span className="measuring" title="The tests start when both passes are done. It takes a few minutes.">
                <Dots />
                Measuring first: your agent's last {round.measuring.requests} requests sent again, token saving {round.measuring.pass} ({round.measuring.pass === "off" ? 1 : 2} of 2)
              </span>
            )}
          </span>
        )}
        {props.rounds.length > 1 && (
          <div className="seg" role="tablist" aria-label="Round">
            {props.rounds.map((r) => (
              <button key={r.n} type="button" role="tab" aria-selected={r.n === round?.n} onClick={() => props.onRound(r.n)}>
                {r.tokenSaving ? "Token saving" : `Round ${r.n}`}
              </button>
            ))}
          </div>
        )}
      </header>
      {round ? (
        <div className="tile-grid" style={{ "--cols": Math.ceil(round.pairs.length / 2) } as CSSProperties}>
          {round.pairs.map((p) => (
            <button
              key={p.key}
              type="button"
              className="tile"
              data-status={p.status}
              data-selected={p.key === props.selected || undefined}
              onClick={() => props.onPick(p)}
              title={`${p.person.name}, ${p.person.behaviour.toLowerCase()}${p.pair.kind === "fresh" ? " (shuffled this round)" : ""}\n${p.title}\n${foot(p)}`}
            >
              <span className="tile-top">
                <Face person={p.person} size={22} />
                <b>{p.person.name}</b>
                <span className="tile-state">
                  {p.status === "passed" ? (
                    <Check />
                  ) : p.status === "failed" ? (
                    <Cross />
                  ) : p.status === "broken" ? (
                    <b className="bang">!</b>
                  ) : p.status === "live" || p.status === "judging" ? (
                    <Dots />
                  ) : null}
                </span>
              </span>
              <span className="tile-task">
                {p.pair.kind === "fresh" && <i className="tile-tag">shuffled</i>}
                {p.title}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="tiles-empty">The tests appear here when the first round starts.</div>
      )}
    </section>
  );
}
