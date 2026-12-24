// The round's tests beside the conversation: who called, what they wanted, how it went. Picking one opens it. The rounds
// are the buttons on top, each with how many passed, so it shows at a glance whether the fixes helped.
import { warnings, type WatchRun } from "@open-mic/core";
import { Check, Cross, Face } from "../face.tsx";
import { Dots } from "../panes/Dots.tsx";
import { BLAME } from "../panes/thread.ts";
import { money, type PairView, type RoundView, type Snapshot } from "../view.ts";

function State({ p }: { p: PairView }) {
  if (p.status === "passed") return <Check />;
  if (p.status === "failed") return <Cross />;
  if (p.status === "broken") return <b className="bang">!</b>;
  if (p.status === "live" || p.status === "judging") return <Dots />;
  return null;
}

/** Under the test's name: who is calling, or what there is to say about how it went. */
function about(p: PairView): string {
  if (p.status === "judging") return "The judge is reading it";
  if (p.status === "broken") return "Couldn't run: not the agent's result";
  if (p.status === "failed" && p.pair.blame && p.pair.blame !== "agent") return BLAME[p.pair.blame] ?? p.pair.blame;
  const warned = warnings(p.pair.score);
  if (p.status === "passed" && warned.length) return warned[0].text;
  return p.person.name === p.person.behaviour ? p.person.name : `${p.person.first}, ${p.person.behaviour.toLowerCase()}`;
}

export function Tests(props: { snap: Snapshot; run: WatchRun; round?: RoundView; selected?: string; onPick(p: PairView): void; onRound(n: number): void; onTokens(): void }) {
  const { snap, run, round } = props;
  if (!round) return null;
  return (
    <aside className="tests">
      <header>
        <b>{round.label}</b>
        <span className="tally">
          <span className="pass">{round.passed} passed</span>
          <span className={round.failed ? "fail" : undefined}>{round.failed} didn't</span>
          {round.broken > 0 && <span title="Something on our side, or the LLM provider, broke. Not a result.">{round.broken} couldn't run</span>}
        </span>
      </header>
      <div className="cells" title={`Target: ${Math.round(run.target * 100)}% passing`}>
        {round.pairs.map((p) => (
          <i key={p.key} className="cell" data-status={p.status} />
        ))}
      </div>
      {snap.rounds.length > 1 && (
        <div className="rounds" role="tablist" aria-label="Round">
          {snap.rounds.map((r) => (
            <button key={r.n} type="button" role="tab" aria-selected={r.n === round.n} title={r.label} onClick={() => props.onRound(r.n)}>
              {r.tokenSaving ? r.short : `Round ${r.n}`}
              <span>
                {r.passed}/{r.pairs.length}
              </span>
            </button>
          ))}
        </div>
      )}
      {round.measuring && (
        <p className="measuring" title="The tests start when both passes are done. It takes a few minutes.">
          <Dots />
          Measuring first: the agent's last {round.measuring.requests} requests sent again, token saving {round.measuring.pass} ({round.measuring.pass === "off" ? 1 : 2} of 2)
        </p>
      )}
      <ol className="test-list">
        {round.pairs.map((p) => (
          <li key={p.key}>
            <button
              type="button"
              className="test"
              data-status={p.status}
              aria-current={p.key === props.selected || undefined}
              onClick={() => props.onPick(p)}
              title={p.pair.kind === "fresh" ? "Shuffled this round: another person tries this task" : undefined}
            >
              <Face person={p.person} size={30} />
              <span className="test-what">
                <b>{p.title}</b>
                <span data-warned={(p.status === "passed" && warnings(p.pair.score).length > 0) || undefined}>{about(p)}</span>
              </span>
              <span className="test-state">
                <State p={p} />
              </span>
            </button>
          </li>
        ))}
      </ol>
      <footer>
        <span>
          <b>{money(snap.spent)}</b> of {money(run.budget.limit_usd)} spent
        </span>
        <button type="button" className="linkish" onClick={props.onTokens} title="Tokens and cost: overall, by round and by test">
          Where it went
        </button>
      </footer>
    </aside>
  );
}
