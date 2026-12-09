// The left rail: how the agent is doing. Every cell is one test, so the chart can be counted, not just read.
import type { CSSProperties } from "react";
import { Lock } from "../face.tsx";
import { money, type Model, type PairView, type RoundView, type Snapshot } from "../view.ts";

const Cell = ({ p, onPick }: { p: PairView; onPick?(p: PairView): void }) => (
  <i className="cell" data-status={p.status} title={`${p.person.name} · ${p.title}`} onClick={onPick && (() => onPick(p))} />
);

/** A round as a column of its tests: passes stack from the bottom, failures sit on top, the rest are still to run. */
function Column({ round, onRound, active }: { round: RoundView; onRound(n: number): void; active: boolean }) {
  const order = { passed: 0, live: 1, judging: 1, queued: 2, broken: 2, failed: 3 } as const;
  const cells = [...round.pairs].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <button type="button" className="col" data-active={active || undefined} data-running={round.running || undefined} onClick={() => onRound(round.n)}>
      <span className="col-n">
        <b>{round.passed}</b>/{round.pairs.length}
      </span>
      <span className="col-cells">
        {cells.map((p) => (
          <Cell key={p.key} p={p} />
        ))}
      </span>
      <span className="col-l">{round.short}</span>
    </button>
  );
}

export function Scoreboard(props: { snap: Snapshot; model: Model; shown?: RoundView; onRound(n: number): void; onPick(p: PairView): void; onEconomics(): void }) {
  const { snap, model, shown, onRound, onPick } = props;
  const { run } = model;
  // The headline is the latest test round; the token-saving check re-runs the same tests and reads as a note under it.
  const head = snap.rounds.findLast((r) => !r.tokenSaving) ?? snap.current;
  const saving = snap.current?.tokenSaving ? snap.current : undefined;
  const first = snap.rounds[0];
  const better = head && first && head !== first && head.passed > first.passed;
  const moved = snap.where === "playground" || snap.rounds.length > 0;

  return (
    <>
      <section className="card score">
        <h3>
          Tests passing<span className="dash">target {Math.round(run.target * 100)}%</span>
        </h3>
        {head ? (
          <>
            <div className="big">
              <b>{head.passed}</b>
              <span>of {head.pairs.length}</span>
            </div>
            <p className="sub">
              {head.running ? `${head.label} · ${head.done} run, ${head.pairs.length - head.done} to go` : head.label}
              {better && (
                <em>
                  up from {first.passed} of {first.pairs.length}
                </em>
              )}
            </p>
            {saving && (
              <p className="sub">
                Token-saving check ·{" "}
                {saving.measuring ? `measuring, pass ${saving.measuring.pass === "off" ? 1 : 2} of 2` : `${saving.passed} of ${saving.running ? saving.done : saving.pairs.length} pass`}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="big">
              <b>–</b>
            </div>
            <p className="sub">The first round hasn't started</p>
          </>
        )}
        <div className="chart">
          <span className="target" style={{ "--target": run.target } as CSSProperties} />
          {snap.rounds.map((r) => (
            <Column key={r.n} round={r} onRound={onRound} active={r.n === shown?.n} />
          ))}
          {!snap.rounds.length && <span className="chart-empty">One column per round</span>}
        </div>
        <div className="budget">
          <span>Spent</span>
          <b>{money(snap.spent)}</b>
          <span>of {money(run.budget.limit_usd)}</span>
          <div className="meter">
            <i style={{ width: `${Math.max(1.5, Math.min(100, (snap.spent / run.budget.limit_usd) * 100))}%` }} />
          </div>
          <button type="button" className="linkish budget-more" onClick={props.onEconomics} title="Tokens and cost: overall, by round and by test">
            Token economics
          </button>
        </div>
      </section>

      <section className="card">
        <h3>Goals</h3>
        <ul className="goals">
          {run.goals.map((g) => {
            const pairs = (shown?.pairs ?? []).filter((p) => run.tasks.find((t) => t.id === p.pair.task_id)?.goal_ids.includes(g.id));
            const passed = pairs.filter((p) => p.status === "passed").length;
            return (
              <li key={g.id}>
                <p>{g.text}</p>
                {pairs.length > 0 && (
                  <div className="goal-cells">
                    {pairs.map((p) => (
                      <Cell key={p.key} p={p} onPick={onPick} />
                    ))}
                    <span>
                      {passed}/{pairs.length}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <h3>
          Where it runs<span>on Runta</span>
        </h3>
        <ul className="machines">
          <li data-on={moved || undefined}>
            <i className="dot" />
            <div>
              <b>Playground computer</b>
              <span>Claude Code and the simulated users</span>
            </div>
          </li>
          <li data-on={moved || undefined}>
            <i className="dot" />
            <div>
              <b>
                Agent computer <Lock />
              </b>
              <span>Your agent, locked down, no keys inside</span>
            </div>
          </li>
        </ul>
      </section>
    </>
  );
}
