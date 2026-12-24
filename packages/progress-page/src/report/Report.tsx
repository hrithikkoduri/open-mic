// The report at the end of a run, set to be read: the result, what the audit caught, how it was tested, what was fixed and
// what is left. The words are the coding agent's; every number is worked out from the run (core run-report.ts). The desktop
// app and the watch page both show this page, and the PDF says the same.
import type { ReactNode } from "react";
import { howTested, reportFacts, reportTitle, usd, type ReportFacts, type ReportWords, type WatchRun } from "@open-mic/core";
import { AgentFace, Check, Face, Out } from "../face.tsx";
import { ms, prepare } from "../view.ts";

export type TestRef = { round: number; task_id: string; persona_id: string };
type Tally = ReportFacts["first"];

const score = (t: Tally) => (t.of ? `${t.ok} of ${t.of}` : "–");
const date = (at?: string) => (at ? new Date(at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** One column a round: how many of its tests passed. In a round that is still going, the tests to come are grey, not red. */
export function Rounds({ rounds }: { rounds: Array<ReportFacts["rounds"][number] & { waiting?: number }> }) {
  const share = (n: number, of: number) => `${of ? (n / of) * 100 : 0}%`;
  return (
    <div className="rp-rounds">
      {rounds.map((r) => (
        <div key={r.n} title={`${r.label}: ${r.passed} of ${r.of} passed${r.waiting ? `, ${r.waiting} to go` : ""}`}>
          <b>
            {r.passed}
            <i>/{r.of}</i>
          </b>
          <span className="rp-col">
            <i data-wait style={{ height: share(r.waiting ?? 0, r.of) }} />
            <i data-fail style={{ height: share(r.of - r.passed - (r.waiting ?? 0), r.of) }} />
            <i style={{ height: share(r.passed, r.of) }} />
          </span>
          <em>{r.label}</em>
        </div>
      ))}
    </div>
  );
}

/** How something did in the first round and in the last. */
function Change({ first, last }: { first: Tally; last: Tally }) {
  const share = (t: Tally) => (t.of ? t.ok / t.of : 0);
  return (
    <span className="rp-change" data-full={(last.of > 0 && last.ok === last.of) || undefined}>
      <span>{score(first)}</span>
      <span className="rp-bar">
        <i style={{ width: `${share(last) * 100}%` }} />
        <u style={{ left: `${share(first) * 100}%` }} title={`First round: ${score(first)}`} />
      </span>
      <b>{score(last)}</b>
    </span>
  );
}

function Fix({ f, run, onTest }: { f: ReportWords["fixed"][number]; run: WatchRun; onTest?(t: TestRef): void }) {
  const model = prepare(run);
  const person = f.test && model.person(f.test.task_id, f.test.persona_id);
  return (
    <li className="rp-fix">
      <h3>
        <Check /> {f.title}
      </h3>
      <div className="rp-sides">
        <p>
          <b>Before</b>
          {f.was}
        </p>
        <p data-now>
          <b>Now</b>
          {f.now}
        </p>
      </div>
      {person && f.test && (
        <button type="button" className="rp-proof" onClick={() => onTest?.({ round: f.round, ...f.test! })} disabled={!onTest}>
          <Face person={person} size={20} />
          Round {f.round}: {model.title(f.test.task_id)}
        </button>
      )}
    </li>
  );
}

/** actions: what can be done with it (download it). onTest: opens the conversation that showed a problem. */
export function Report({ run, actions, onTest }: { run: WatchRun; actions?: ReactNode; onTest?(t: TestRef): void }) {
  const facts = reportFacts(run);
  if (!facts) return null;
  const words = run.report;
  const model = prepare(run);
  const cost = facts.usd_per_conversation;
  return (
    <div className="rp-box">
      <article className="rp">
        <header>
          <div className="rp-top">
            <AgentFace size={34} name={run.agent} />
            <span>
              <b>{facts.agent}</b>
              <em>{date(facts.at)}</em>
            </span>
            {actions}
            {facts.pr && (
              <a className="btn primary" href={facts.pr.url} target="_blank" rel="noreferrer">
                Pull request #{facts.pr.number} <Out />
              </a>
            )}
          </div>
          <h1>{reportTitle(facts)}</h1>
          {words && <p>{words.summary}</p>}
        </header>

        <div className="rp-hero">
          <Rounds rounds={facts.rounds} />
          <dl>
            <div>
              <dt>Conversations</dt>
              <dd>{facts.conversations}</dd>
            </div>
            <div>
              <dt>{cost ? "One conversation costs" : "Spent on testing"}</dt>
              <dd>
                {cost ? usd(cost.after) : usd(facts.spent_usd)}
                {cost && <i>was {usd(cost.before)}</i>}
              </dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{facts.minutes < 90 ? `${facts.minutes} min` : `${(facts.minutes / 60).toFixed(1)} h`}</dd>
            </div>
          </dl>
        </div>

        {words && words.caught.length > 0 && (
          <Section title="What the audit caught">
            <ul className="rp-list">
              {words.caught.map((c) => (
                <li key={c.what}>
                  <span>{c.what}</span>
                  {c.file && <code>{c.file.split("/").pop()}</code>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="How it was tested">
          <ul className="rp-how">
            {howTested(facts).map((h, i) => (
              <li key={h.title}>
                <b>{h.title}</b>
                <span>{h.text}</span>
                {i === 1 && (
                  <span className="rp-faces">
                    {run.personas.map((p) => (
                      <Face key={p.id} person={model.person(Object.entries(run.played).find(([, who]) => who === p.id)?.[0] ?? "", p.id)} size={24} />
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="What was tested">
          <ul className="rp-list">
            {facts.goals.map((g) => (
              <li key={g.text}>
                <span>{g.text}</span>
                <Change first={g.first} last={g.last} />
              </li>
            ))}
          </ul>
        </Section>

        {words && words.fixed.length > 0 && (
          <Section title="What was fixed">
            <ul className="rp-fixes">
              {words.fixed.map((f) => (
                <Fix key={f.title} f={f} run={run} onTest={onTest} />
              ))}
            </ul>
          </Section>
        )}

        {facts.measures.length > 0 && (
          <Section title="How every test did">
            <ul className="rp-list">
              {facts.measures.map((m) => (
                <li key={m.id}>
                  <span>{m.name}</span>
                  <Change first={m.first} last={m.last} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        {words && words.left.length > 0 && (
          <Section title="Still worth doing">
            <ul className="rp-left">
              {words.left.map((l) => (
                <li key={l.title}>
                  <b>{l.title}</b>
                  <span>{l.why}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </article>
    </div>
  );
}

/** Whether there is something to report yet: the words are written, or the run is over with numbers of its own. */
export const hasReport = (run: WatchRun, now: number): boolean => {
  const at = run.rounds.at(-1)?.ended_at;
  return Boolean(run.report) && (!run.recorded || (at !== undefined && now >= ms(at)));
};
