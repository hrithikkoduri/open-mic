// How the run is going, in one look: each round's score, whether each goal holds, how the tests did on each measure, and
// what was changed in the agent between rounds. Every square is a test: a press opens its conversation.
import { MEASURES, type MeasureId, type WatchCommit, type WatchRun } from "@open-mic/core";
import { Rounds } from "../report/Report.tsx";
import { commitBody, commitTitle, commitTotals, scoreOf, type PairView, type RoundView, type Snapshot } from "../view.ts";

type State = "ok" | "must" | "warn" | "show" | "wait" | "live";
interface Square {
  p: PairView;
  state: State;
  /** What is said of it when pointed at. */
  about: string;
}

const over = (p: PairView) => p.status === "passed" || p.status === "failed";
const waiting = (p: PairView): State => (p.status === "live" || p.status === "judging" ? "live" : "wait");

function Row({ name, squares, onPick }: { name: string; squares: Square[]; onPick(p: PairView): void }) {
  const judged = squares.filter((s) => over(s.p));
  return (
    <li>
      <span>{name}</span>
      <span className="squares">
        {squares.map((s) => (
          <button key={s.p.key} type="button" data-state={s.state} title={s.about} aria-label={s.about} disabled={s.p.status === "queued"} onClick={() => onPick(s.p)} />
        ))}
      </span>
      <b>{judged.length ? `${judged.filter((s) => s.state === "ok").length} of ${judged.length}` : "–"}</b>
    </li>
  );
}

function Fixes({ commits, onDiff }: { commits: WatchCommit[]; onDiff(sha: string): void }) {
  return (
    <ul className="rp-list fixes">
      {commits.map((c) => {
        const t = commitTotals(c);
        return (
          <li key={c.sha}>
            <button type="button" onClick={() => onDiff(c.sha)}>
              <span>
                <b>{commitTitle(c)}</b>
                <span>{commitBody(c)}</span>
              </span>
              <em>
                <i data-plus>+{t.added}</i> <i data-minus>−{t.removed}</i>
              </em>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Results({
  run,
  snap,
  round,
  onRound,
  onPick,
  onDiff,
}: {
  run: WatchRun;
  snap: Snapshot;
  round: RoundView;
  onRound(n: number): void;
  onPick(p: PairView): void;
  onDiff(sha: string): void;
}) {
  const goalsOf = new Map(run.tasks.map((t) => [t.id, t.goal_ids]));
  const held = (p: PairView): State => (over(p) ? (scoreOf(p.pair).find((s) => s.id === "job")?.ok ? "ok" : "must") : waiting(p));
  const scored = new Set(round.pairs.filter(over).flatMap((p) => p.pair.score?.map((s) => s.id) ?? []));
  const fixes = snap.commits.filter((c) => c.round);
  const done = round.pairs.filter(over).length;
  return (
    <div className="results rp-box">
      <div className="rp">
        <header>
          <h1>
            {round.passed} of {done} pass{done < round.pairs.length && " so far"}
          </h1>
          {snap.rounds.length > 1 && (
            <div className="seg" role="tablist" aria-label="Round">
              {snap.rounds.map((r) => (
                <button key={r.n} type="button" role="tab" aria-selected={r.n === round.n} onClick={() => onRound(r.n)}>
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="rp-hero">
          <Rounds rounds={snap.rounds.map((r) => ({ label: r.label, n: r.n, passed: r.passed, of: r.pairs.length, waiting: r.pairs.length - r.pairs.filter(over).length }))} />
          <dl>
            <div>
              <dt>Target</dt>
              <dd>{Math.round(run.target * 100)}%</dd>
            </div>
            <div>
              <dt>Conversations</dt>
              <dd>{snap.rounds.flatMap((r) => r.pairs).filter(over).length}</dd>
            </div>
            <div>
              <dt>Spent</dt>
              <dd>
                ${snap.spent.toFixed(2)}
                <i>of ${run.budget.limit_usd}</i>
              </dd>
            </div>
          </dl>
        </div>

        <section>
          <h2>Goals</h2>
          <ul className="rp-list rows">
            {run.goals.map((g) => (
              <Row key={g.id} name={g.text} onPick={onPick} squares={round.pairs.filter((p) => goalsOf.get(p.pair.task_id)?.includes(g.id)).map((p) => ({ p, state: held(p), about: p.title }))} />
            ))}
          </ul>
        </section>

        {scored.size > 0 && (
          <section>
            <h2>How every test did</h2>
            <ul className="rp-list rows">
              {(Object.keys(MEASURES) as MeasureId[])
                .filter((id) => scored.has(id))
                .map((id) => (
                  <Row
                    key={id}
                    name={MEASURES[id].name}
                    onPick={onPick}
                    squares={round.pairs.map((p) => {
                      const s = over(p) ? p.pair.score?.find((x) => x.id === id) : undefined;
                      return { p, state: s ? (s.ok ? "ok" : s.say) : waiting(p), about: s ? `${p.title}: ${s.text}` : p.title };
                    })}
                  />
                ))}
            </ul>
          </section>
        )}

        {fixes.length > 0 && (
          <section>
            <h2>What was fixed</h2>
            <Fixes commits={fixes} onDiff={onDiff} />
          </section>
        )}
      </div>
    </div>
  );
}
