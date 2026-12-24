// The Run tab: where the session is on its way from audit to pull request, what is happening now (or what is yours to
// do), the score round by round, the goals, and the current round's tests. A test opens its conversation and verdict.
import { useState } from "react";
import { warnings, type WatchRun } from "@open-mic/core";
import { Face } from "@watch/face.tsx";
import { ready, type ReadyStep } from "@watch/ready.ts";
import { Ready } from "@watch/Ready.tsx";
import { money, scoreOf, STAGES, type PairView, type RoundView, type Snapshot } from "@watch/view.ts";
import { Arrow, Check, Cloud, Cross, Lock } from "./icons.tsx";
import { GithubSettled, NoPullRequest, PullRequest } from "./GithubCards.tsx";
import type { FormMeta, GithubStep, Todo } from "./live.ts";
import { Place, RuntaLogo } from "./logos.tsx";
import { isConfirm, Moves, type MoveActions } from "./Moves.tsx";
import { PlanCard } from "./PlanCard.tsx";
import { ScoreRows } from "./Score.tsx";
import type { Measured } from "./Scored.tsx";
import { WatchNotice } from "./WatchNotice.tsx";

/** Status notes come in lower case; a line on its own starts with a capital. */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Where each step happens. The audit and the plan are on this Mac; from setup on, everything is on Runta. */
const PLACES = [
  { key: "laptop", label: "On this Mac", note: "Free, no account", steps: [0, 1] },
  { key: "playground", label: "On Runta", note: "Keeps going with the app closed", steps: [2, 3, 4] },
] as const;
/** The third step, said as what happens in it. */
const STEP_NAME: Partial<Record<(typeof STAGES)[number], string>> = { Runta: "Setup" };

function Journey({ stage, done, where }: { stage: number; done: boolean; where: "laptop" | "playground" }) {
  return (
    <div className="journey">
      {PLACES.map((place, n) => {
        const here = !done && where === place.key;
        return (
          <section key={place.key} className={`zone${here ? " here" : ""}${done || stage > place.steps[place.steps.length - 1] ? " past" : ""}`}>
            {n > 0 && (
              <span className="zone-arrow" title="When you approve the plan, the session moves to Runta">
                <Arrow size={13} />
              </span>
            )}
            <header>
              <Place at={place.key} />
              <b>{place.label}</b>
              {here && <span className="zone-now">Now</span>}
              <em>{place.note}</em>
            </header>
            <ol>
              {place.steps.map((i) => {
                const state = done || i < stage ? "is-done" : i === stage ? "is-now" : "is-next";
                return (
                  <li key={STAGES[i]} className={state}>
                    <span className="journey-dot">{state === "is-done" ? <Check size={11} /> : null}</span>
                    <span className="journey-label">{STEP_NAME[STAGES[i]] ?? STAGES[i]}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function GettingReady({ steps, now, live, where, paused }: { steps: ReadyStep[]; now: number; live: boolean; where: "laptop" | "playground"; paused: boolean }) {
  return (
    <section className="now getting-ready">
      <h2>Getting your agent ready</h2>
      <p>{where === "playground" ? "It keeps going with this app closed." : "Keep this app open until it has moved to Runta."}</p>
      <Ready steps={steps} now={now} live={live} paused={paused} />
    </section>
  );
}

function Now({ snap, finished, planning = false }: { snap: Snapshot; finished: boolean; planning?: boolean }) {
  const going = snap.phase.key !== "done" && !finished;
  return (
    <section className={`now phase-${snap.phase.key}`}>
      {going && <i className="spin now-spin" />}
      <div className="eyebrow">{snap.phase.key === "done" ? "Done" : "Now"}</div>
      <h2>{snap.status?.now ?? (planning ? "Writing the plan for what you picked" : snap.phase.label)}</h2>
      {(snap.status?.why || planning) && <p>{snap.status?.why ? sentence(snap.status.why) : "You see it before anything runs."}</p>}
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

function Budget({ spent, limit, free }: { spent: number; limit: number; free: boolean }) {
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
      <p>
        {free ? "Your agent's own LLM calls. The simulated users and the judge cost nothing extra." : "Your agent's own LLM calls, plus the simulated users, services and judge."} Rounds stop at the
        budget.
      </p>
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
          // A goal is held or broken by the test's own rules; what every test is checked for has its rows below.
          const held = (t: PairView) => (t.status === "failed" && scoreOf(t.pair).find((s) => s.id === "job")?.ok ? "passed" : t.status);
          const passed = tests.filter((t) => held(t) === "passed").length;
          return (
            <li key={g.id}>
              <span className="goal-text">{g.text}</span>
              <span className="goal-pips">
                {tests.map((t) => (
                  <i key={t.key} className={held(t)} />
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
  const steps: Array<[string, string, "laptop" | "playground"]> = [
    ["A free audit", "Your agent's code is read on this Mac: what it can change, which keys and outside hosts it uses, and what is worth testing. No account needed.", "laptop"],
    ["A plan you approve", "Goals that must always hold, tasks to try, and simulated users with different manners. Nothing runs until you say go.", "laptop"],
    [
      "Rounds on Runta",
      "Your agent runs on its own locked-down computer. Simulated users talk to it, a judge grades each conversation, and what fails gets fixed. It keeps going with this app closed.",
      "playground",
    ],
    ["A pull request", "The fixes land on their own branch, with a report of what was tested and what changed.", "playground"],
  ];
  return (
    <section className="first-steps">
      <div className="eyebrow">How it goes</div>
      <ol>
        {steps.map(([title, text, at], i) => (
          <li key={title} style={{ "--i": i } as React.CSSProperties}>
            <span>{i + 1}</span>
            <div>
              <b>
                {title}
                <span className="place">
                  <Place at={at} size={12} /> {at === "playground" ? "On Runta" : "On this Mac"}
                </span>
              </b>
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
  const warned = warnings(p.pair.score).length;
  return (
    <button className={`test ${p.status}`} onClick={onOpen} disabled={p.status === "queued"}>
      <Face person={p.person} size={34} />
      <span className="test-text">
        <b>{p.person.name}</b>
        <span>{p.title}</span>
      </span>
      {p.status === "passed" && warned > 0 && <span className="test-warned">{warned === 1 ? "1 warning" : `${warned} warnings`}</span>}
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
  github,
  confirm,
  measures,
  onMeasures,
  planning = false,
  live,
  watch,
  onWatch,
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
  /** How the pull request is opened. Absent when the agent isn't on GitHub. */
  github?: GithubStep;
  confirm: boolean;
  /** What every test is scored on, and what the person has set so far. */
  measures?: Measured;
  onMeasures(m: Measured): void;
  /** The user just picked what to test: its plan is being written. */
  planning?: boolean;
  /** Now is really now: running times count on by themselves. */
  live: boolean;
  /** The watch page's link, once there is one. */
  watch?: string;
  onWatch(): void;
  actions: MoveActions;
  onOpenTest(key: string): void;
}) {
  const [picked, setPicked] = useState<number | undefined>();
  const round = snap.rounds.find((r) => r.n === picked) ?? snap.current;
  const warned = round?.pairs.filter((p) => p.status === "passed" && warnings(p.pair.score).length).length ?? 0;
  const yours = todos.length > 0 || Boolean(waiting);
  // Until the first round there is no score, no spending and no test to show: only what gets it ready.
  const before = !snap.rounds.length;
  // Over, with nothing opened: the fixes are saved, and the pull request is still theirs to ask for.
  const unopened = github && !snap.pr && !github.ask && (github.via === "none" || github.wanted) && Boolean(run.report || finished);
  const steps = before && !finished && !confirm && !snap.pr ? ready(run, snap.events) : undefined;
  return (
    <div className="run">
      <Journey stage={stage} done={Boolean(snap.pr) || finished} where={where} />
      <Moves todos={todos.filter((t) => !confirm || !isConfirm(t))} forms={forms} github={github} waiting={confirm ? undefined : waiting} actions={actions} />
      {confirm && <PlanCard run={run} github={github} measures={measures} onMeasures={onMeasures} onConfirm={actions.confirmPlan} onRead={actions.showPlan} />}
      {steps ? (
        <GettingReady steps={steps} now={snap.now} live={live} where={where} paused={yours} />
      ) : (
        !yours &&
        (snap.pr ? (
          <PullRequest pr={snap.pr} step={github} onOpen={actions.open} />
        ) : unopened ? (
          <NoPullRequest step={github} here={finished} actions={actions} />
        ) : (
          (snap.events.length > 0 || planning) && <Now snap={snap} finished={finished} planning={planning} />
        ))
      )}
      {before && !confirm && !finished && github?.via && where === "laptop" && <GithubSettled step={github} />}
      {watch && before && !finished && <WatchNotice link={watch} onWatch={onWatch} />}
      {!before ? (
        <>
          <div className="tiles">
            <Score rounds={snap.rounds} target={run.target} />
            <Budget spent={snap.spent} limit={run.budget.limit_usd} free={Boolean(run.played_free)} />
            <Computers where={where} finished={finished} />
          </div>
          <Goals run={run} round={round} />
          {round && <ScoreRows round={round} onOpen={onOpenTest} />}
        </>
      ) : (
        !run.tasks.length && <FirstSteps />
      )}
      {round && (
        <section className="tests">
          <header>
            <div className="eyebrow">
              {round.label} · {round.pairs.length} tests
              <span className="tally">
                <b className="pass">{round.passed} passed</b>
                <b className="fail">{round.failed} didn't</b>
                {warned > 0 && <b className="warn">{warned} with a warning</b>}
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
