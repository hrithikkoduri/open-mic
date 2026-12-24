// The coding agent running behind, on Runta: a thread of its own, one part after another. It plays the simulated users,
// answers for the outside services, and judges each test once it is over. Nobody talks to it, so it is only to watch.
import { useMemo, useState } from "react";
import type { BehindNote } from "@open-mic/core";
import { Face } from "@watch/face.tsx";
import { lasted } from "@watch/ready.ts";
import { useStick } from "@watch/use-stick.ts";
import { clock, ms, type Model, type Person } from "@watch/view.ts";
import { Check, Cross, Plug, Scale } from "./icons.tsx";

interface Test {
  key: string;
  title: string;
  person?: Person;
  notes: BehindNote[];
}

/** The parts by the test they were for: tests run one at a time, and a judgement ends one. */
export function byTest(notes: BehindNote[], model: Model): Test[] {
  const out: Test[] = [];
  for (const n of notes) {
    const last = out.at(-1);
    const before = last?.notes.at(-1);
    let test = last;
    if (!last || !before || before.task_id !== n.task_id || (before.part === "judge" && n.part !== "judge"))
      out.push((test = { key: n.id, title: n.task_id ? model.title(n.task_id) : "Trying things out", notes: [] }));
    test!.notes.push(n);
    if (n.part !== "service" && n.task_id) test!.person ??= model.person(n.task_id, n.who);
  }
  return out;
}

function Part({ n, person, now }: { n: BehindNote; person?: Person; now: number }) {
  const [open, setOpen] = useState(false);
  const going = n.ms === undefined;
  const name = person?.first ?? "the user";
  const [icon, label] =
    n.part === "user"
      ? [person ? <Face person={person} size={22} /> : null, going ? `Thinking of what ${name} says` : `As ${name}`]
      : n.part === "service"
        ? [<Plug size={14} />, going ? `Answering as the ${n.who} service` : `As the ${n.who} service`]
        : [
            n.pass === undefined ? <Scale size={14} /> : n.pass ? <Check size={14} /> : <Cross size={14} />,
            going ? "Judging the conversation" : n.pass === undefined ? "As the judge" : `As the judge: ${n.pass ? "passed" : "didn't pass"}`,
          ];
  return (
    <li className={`part ${n.part}${n.error ? " failed" : ""}`} data-pass={n.pass}>
      <span className="part-mark">{going ? <i className="spin" /> : icon}</span>
      <div>
        <header>
          <b>{label}</b>
          <time>{going ? lasted(now - ms(n.at)) : lasted(n.ms!)}</time>
        </header>
        {n.what && <code>{n.what}</code>}
        {n.error ? (
          <p>{n.error}</p>
        ) : n.part === "service" && n.said ? (
          <button className={`part-reply${open ? " open" : ""}`} onClick={() => setOpen((o) => !o)} title={open ? "Show less" : "Show the whole answer"}>
            {n.said}
          </button>
        ) : (
          n.said && <p>{n.said}</p>
        )}
      </div>
    </li>
  );
}

export function Behind({ notes, model, now, agent }: { notes: BehindNote[]; model: Model; now: number; agent: string }) {
  const tests = useMemo(() => byTest(notes, model), [notes, model]);
  const stick = useStick<HTMLDivElement>(`${notes.length}:${notes.at(-1)?.ms}`);
  return (
    <div className="stream behind" ref={stick.ref} onScroll={stick.onScroll}>
      <div className="stream-in">
        <p className="behind-about">
          This is a second {agent}, on Runta. It plays the simulated users, answers for the outside services, and judges each test. It never sees the fixes the first one makes.
        </p>
        {!tests.length && <p className="behind-none">It starts with the first test.</p>}
        {tests.map((t) => (
          <section key={t.key}>
            <h3>
              {t.title}
              <time>{clock(ms(t.notes[0].at))}</time>
            </h3>
            <ol>
              {t.notes.map((n) => (
                <Part key={n.id} n={n} person={t.person} now={now} />
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
