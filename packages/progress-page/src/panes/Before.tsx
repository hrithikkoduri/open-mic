// Before the first round: what is getting the agent ready, live, and beside it the tests it will face.
import type { WatchRun } from "@open-mic/core";
import { AgentFace, Face } from "../face.tsx";
import { Ready } from "../Ready.tsx";
import { ready } from "../ready.ts";
import type { Model, Snapshot } from "../view.ts";

export function Before({ run, model, snap, live }: { run: WatchRun; model: Model; snap: Snapshot; live: boolean }) {
  const steps = ready(run, snap.events);
  const planned = snap.stage > 0 ? run.tasks : [];
  return (
    <>
      <main className="before">
        <section>
          <AgentFace size={72} name={run.agent} awake={Boolean(steps)} />
          <h1>{steps ? `Getting ${run.agent ?? "the agent"} ready` : snap.phase.label}</h1>
          <p>{steps ? "The first test starts when this list is done." : snap.status?.now}</p>
          {steps && <Ready steps={steps} now={snap.now} live={live} />}
        </section>
      </main>
      <aside className="tests">
        <header>
          <b>{planned.length ? `${planned.length} tests are coming` : "No tests planned yet"}</b>
        </header>
        <ol className="test-list">
          {planned.map((t) => {
            const person = model.person(t.id, run.played[t.id]);
            return (
              <li key={t.id} className="test" data-status="queued">
                <Face person={person} size={30} />
                <span className="test-what">
                  <b>{t.title}</b>
                  <span>{person.name === person.behaviour ? person.name : `${person.first}, ${person.behaviour.toLowerCase()}`}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </aside>
    </>
  );
}
