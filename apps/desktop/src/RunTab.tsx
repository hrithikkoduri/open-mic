// The Run tab: where the session is on its way from audit to pull request, what is happening now (or what is yours to
// do), the score round by round, the goals, and the current round's tests. A test opens its conversation and verdict.
import { useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { Face } from "@watch/face.tsx";
import { money, STAGES, type PairView, type RoundView, type Snapshot } from "@watch/view.ts";
import { Check, Cloud, Cross, Lock, Out } from "./icons.tsx";
import type { FormMeta, Todo } from "./live.ts";
import { GithubLogo, RuntaLogo } from "./logos.tsx";
import { Moves, type MoveActions } from "./Moves.tsx";

/** Status notes come in lower case; a line on its own starts with a capital. */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Journey({ stage, done }: { stage: number; done: boolean }) {
  return (
    <ol className="journey">
      {STAGES.map((label, i) => {
        const state = done || i < stage ? "is-done" : i === stage ? "is-now" : "is-next";
        return (
          <li key={label} className={state}>
            <span className="journey-dot">{state === "is-done" ? <Check size={11} /> : null}</span>
            <span className="journey-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Now({ snap }: { snap: Snapshot }) {
  return (
    <section className={`now phase-${snap.phase.key}`}>
      <div className="eyebrow">{snap.phase.key === "done" ? "Done" : "Now"}</div>
      <h2>{snap.pr ? `Pull request #${snap.pr.number} is open` : (snap.status?.now ?? snap.phase.label)}</h2>
      {snap.pr ? (
        <a className="btn" href={snap.pr.url} target="_blank" rel="noreferrer">
          <GithubLogo /> Open the pull request <Out size={13} />
        </a>
      ) : (
        snap.status?.why && <p>{sentence(snap.status.why)}</p>
      )}
    </section>
  );
}

/** The score: one column a round, green for passed and red for failed, against the target line. */
function Score({ rounds, target }: { rounds: RoundView[]; target: number }) {
  const current = rounds.at(-1);
  const total = current?.pairs.length ?? 0;
  return (
    <section className="tile score">
      <div className="eyebrow">Tests passing</div>
      <div className="score-big">
        <b>{current?.passed ?? 0}</b>
        <span>of {total || "–"}</span>
      </div>
      <div className="score-bars">
        <i className="target" style={{ "--t": target } as React.CSSProperties}>
          <em>target {Math.round(target * 100)}%</em>
        </i>
        {rounds.map((r) => {
          const all = r.pairs.length || 1;
          return (
            <div key={r.n} className={`bar${r.running ? " running" : ""}`}>
              <div className="bar-col">
                <i className="fail" style={{ height: `${(r.failed / all) * 100}%` }} />
                <i className="pass" style={{ height: `${(r.passed / all) * 100}%` }} />
              </div>
              <span>{r.short}</span>
            </div>
          );
        })}
        {!rounds.length && <div className="bars-empty">The first round fills this in</div>}
      </div>
    </section>
  );
}

function Budget({ spent, limit }: { spent: number; limit: number }) {
  return (
    <section className="tile budget">
      <div className="eyebrow">Spent</div>
      <div className="score-big">
        <b>{money(spent)}</b>
        <span>of {money(limit)}</span>
      </div>
      <div className="meter">
        <i style={{ width: `${limit ? Math.min(100, (spent / limit) * 100) : 0}%` }} />
      </div>
      <p>Your agent's own LLM calls, plus the simulated users, services and judge. Rounds stop at the budget.</p>
    </section>
  );
}

function Computers({ where, finished }: { where: "laptop" | "playground"; finished: boolean }) {
  const up = where === "playground" && !finished;
  if (finished)
    return (
      <section className="tile computers">
        <div className="eyebrow">Where it runs</div>
        <ul>
          <li>
            <Cloud />
            <div>
              <b>Nothing is running</b>
              <span>Both computers were deleted when the session was finished. Its plan, rounds and report are on this Mac.</span>
            </div>
          </li>
        </ul>
      </section>
    );
  return (
    <section className="tile computers">
      <div className="eyebrow with-logo">
        Where it runs
        <span>
          <RuntaLogo size={13} /> Runta
        </span>
      </div>
      <ul>
        <li className={up ? "up" : ""}>
          <Cloud />
          <div>
            <b>Playground computer</b>
            <span>{up ? "Awake. The agent you talk to, and the simulated users" : "Not set up yet: everything is on this Mac"}</span>
          </div>
        </li>
        <li className={up ? "up" : ""}>
          <Lock />
          <div>
            <b>Agent computer</b>
            <span>{up ? "Awake. Your agent, network locked, no keys inside" : "Made when you say go"}</span>
          </div>
        </li>
      </ul>
    </section>
  );
}

function Goals({ run, round }: { run: WatchRun; round?: RoundView }) {
  return (
    <section className="goals">
      <div className="eyebrow">Goals</div>
      <ul>
        {run.goals.map((g) => {
          const tests = (round?.pairs ?? []).filter((p) => run.tasks.find((t) => t.id === p.pair.task_id)?.goal_ids.includes(g.id));
          const passed = tests.filter((t) => t.status === "passed").length;
          return (
            <li key={g.id}>
              <span className="goal-text">{g.text}</span>
              <span className="goal-pips">
                {tests.map((t) => (
                  <i key={t.key} className={t.status} />
                ))}
              </span>
              <span className="goal-count">{tests.length ? `${passed} of ${tests.length}` : "–"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Before there is a plan: what is about to happen, so the empty stage says something. */
function FirstSteps() {
  const steps = [
    ["A free audit", "Your agent's code is read on this Mac: what it can change, which keys and outside hosts it uses, and what is worth testing. No account needed."],
    ["A plan you approve", "Goals that must always hold, tasks to try, and simulated users with different manners. Nothing runs until you say go."],
    ["Rounds on Runta", "Your agent runs on its own locked-down computer. Simulated users talk to it, a judge grades each conversation, and what fails gets fixed."],
    ["A pull request", "The fixes land on their own branch, with a report of what was tested and what changed."],
  ];
  return (
    <section className="first-steps">
      <div className="eyebrow">How it goes</div>
      <ol>
        {steps.map(([title, text], i) => (
          <li key={title} style={{ "--i": i } as React.CSSProperties}>
            <span>{i + 1}</span>
            <div>
              <b>{title}</b>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const STATUS_WORD: Record<PairView["status"], string> = { queued: "Waiting", live: "Talking now", judging: "Being judged", passed: "Passed", failed: "Didn't pass", broken: "Couldn't run" };

function TestTile({ p, onOpen }: { p: PairView; onOpen(): void }) {
  return (
    <button className={`test ${p.status}`} onClick={onOpen} disabled={p.status === "queued"}>
      <Face person={p.person} size={34} />
      <span className="test-text">
        <b>{p.person.name}</b>
        <span>{p.title}</span>
      </span>
      <span className="test-state" title={STATUS_WORD[p.status]}>
        {p.status === "passed" && <Check size={14} />}
        {p.status === "failed" && <Cross size={14} />}
        {(p.status === "live" || p.status === "judging") && (
          <span className="dots">
            <i />
            <i />
            <i />
          </span>
        )}
      </span>
    </button>
  );
}

export function RunTab({
  run,
  snap,
  where,
  stage,
  waiting,
  finished,
  todos,
  forms,
  confirm,
  actions,
  onOpenTest,
}: {
  run: WatchRun;
  snap: Snapshot;
  where: "laptop" | "playground";
  stage: number;
  waiting?: string;
  finished: boolean;
  todos: Todo[];
  forms: FormMeta[];
  confirm: boolean;
  actions: MoveActions;
  onOpenTest(key: string): void;
}) {
  const [picked, setPicked] = useState<number | undefined>();
  const round = snap.rounds.find((r) => r.n === picked) ?? snap.current;
  return (
    <div className="run">
      <Journey stage={stage} done={Boolean(snap.pr)} />
      <Moves todos={todos} forms={forms} confirm={confirm} waiting={waiting} actions={actions} />
      {(snap.events.length > 0 || snap.pr) && <Now snap={snap} />}
      {run.tasks.length ? (
        <>
          <div className="tiles">
            <Score rounds={snap.rounds} target={run.target} />
            <Budget spent={snap.spent} limit={run.budget.limit_usd} />
            <Computers where={where} finished={finished} />
          </div>
          <Goals run={run} round={snap.current} />
        </>
      ) : (
        <FirstSteps />
      )}
      {round && (
        <section className="tests">
          <header>
            <div className="eyebrow">
              {round.label} · {round.pairs.length} tests
              <span className="tally">
                <b className="pass">{round.passed} passed</b>
                <b className="fail">{round.failed} didn't</b>
                {round.pairs.length - round.done > 0 && <b>{round.pairs.length - round.done} to go</b>}
              </span>
            </div>
            {snap.rounds.length > 1 && (
              <div className="segmented small">
                {snap.rounds.map((r) => (
                  <button key={r.n} role="radio" aria-checked={r.n === round.n} onClick={() => setPicked(r.n)}>
                    {r.short}
                  </button>
                ))}
              </div>
            )}
          </header>
          <div className="test-grid">
            {round.pairs.map((p) => (
              <TestTile key={p.key} p={p} onOpen={() => onOpenTest(p.key)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
