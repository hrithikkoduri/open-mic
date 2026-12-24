// The plan, readable: what must hold (goals), what is tried (tasks), who tries it (simulated users), and when to stop.
import type { WatchRun } from "@open-mic/core";
import { Face } from "@watch/face.tsx";
import { money, type Model } from "@watch/view.ts";
import { LockedNote, Scored, type Measured } from "./Scored.tsx";

/** onMeasures: while the plan waits to be confirmed. */
export function PlanTab({ run, model, measures, onMeasures }: { run: WatchRun; model: Model; measures?: Measured; onMeasures?(m: Measured): void }) {
  if (!run.tasks.length)
    return (
      <div className="reading">
        <div className="empty-note">
          <b>No plan yet</b>
          <span>After the audit, the plan shows here: the goals, the tasks, and the simulated users who try them.</span>
        </div>
      </div>
    );
  const taskOf = (personaId: string) => Object.entries(run.played).find(([, p]) => p === personaId)?.[0] ?? run.tasks[0]?.id;
  return (
    <div className="plan reading">
      <section>
        <div className="eyebrow">Goals · what must always hold</div>
        <ol className="plan-goals">
          {run.goals.map((g, i) => (
            <li key={g.id}>
              <span>{i + 1}</span>
              {g.text}
            </li>
          ))}
        </ol>
      </section>

      {measures && (
        <section>
          <div className="eyebrow measures-head">
            How every test is scored
            {!onMeasures && <LockedNote />}
          </div>
          <Scored measures={measures} onChange={onMeasures} />
        </section>
      )}

      <section>
        <div className="eyebrow">Stop when</div>
        <div className="rules">
          <div>
            <b>{Math.round(run.target * 100)}%</b>
            <span>of core tests pass</span>
          </div>
          <div>
            <b>{money(run.budget.limit_usd)}</b>
            <span>is spent</span>
          </div>
          <div>
            <b>{run.tasks.length}</b>
            <span>tasks, every round</span>
          </div>
        </div>
      </section>

      <section>
        <div className="eyebrow">Simulated users · {run.personas.length}</div>
        <ul className="people">
          {run.personas.map((p) => {
            const person = model.person(taskOf(p.id) ?? "", p.id);
            return (
              <li key={p.id}>
                <Face person={person} size={44} />
                <div>
                  <b>{person.name === person.behaviour ? person.behaviour : person.name}</b>
                  {person.name !== person.behaviour && <span className="manner">{person.behaviour}</span>}
                  <p>{p.voice}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="eyebrow">Tasks · {run.tasks.length}</div>
        <ul className="tasks">
          {run.tasks.map((t) => {
            const person = model.person(t.id, run.played[t.id]);
            return (
              <li key={t.id}>
                <Face person={person} size={30} />
                <div>
                  <b>{t.title}</b>
                  {t.opening && <p>{t.opening}</p>}
                  <div className="tags">
                    {t.goal_ids.map((id) => (
                      <span key={id} className="chip">
                        Goal {run.goals.findIndex((g) => g.id === id) + 1}
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
