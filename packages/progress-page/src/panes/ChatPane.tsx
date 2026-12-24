// One test conversation: a simulated user (a person with a name and a manner) talking to the user's agent. It reads
// like a chat between people: who is typing, what the agent did between its lines, how it ended and the judge's verdict.
import { memo, useState, type ReactNode } from "react";
import type { MeasureId, WatchServiceCall } from "@open-mic/core";
import { AgentFace, Face } from "../face.tsx";
import { useStick } from "../use-stick.ts";
import { clock, ms, reveal, scoreOf, type Model, type PairView } from "../view.ts";
import { brief, ServiceList, Services, Tool } from "./Calls.tsx";
import { Dots } from "./Dots.tsx";
import { usePlayhead } from "./playhead.ts";
import { SaidText, Typed } from "./Said.tsx";
import { ending, thread, type Item } from "./thread.ts";
import { Broke, Flag, Verdict } from "./Verdict.tsx";

const STATUS: Record<PairView["status"], string> = { queued: "Waiting", live: "Live", judging: "Being judged", passed: "Passed", failed: "Failed", broken: "Couldn't run" };

type Said<K extends "user" | "agent"> = Extract<Item, { kind: K }>;
type StepItem = Exclude<Item, { kind: "user" | "agent" }>;
type Turn = { side: "user"; at: string; said: Said<"user"> } | { side: "agent"; at?: string; speaker: string; steps: StepItem[]; said?: Said<"agent"> };

/** The conversation as turns: each thing a person said, and each agent reply with the steps it took to get there. */
function turnsOf(items: Item[]): Turn[] {
  const out: Turn[] = [];
  let steps: StepItem[] = [];
  let speaker = "Your agent";
  for (const item of items) {
    if (item.kind === "user") out.push({ side: "user", at: item.at, said: item });
    else if (item.kind === "agent") {
      out.push({ side: "agent", at: item.at, speaker: item.speaker, steps, said: item });
      speaker = item.speaker;
      steps = [];
    } else {
      if (item.kind === "handoff") speaker = item.to;
      steps.push(item);
    }
  }
  if (steps.length) out.push({ side: "agent", speaker, steps }); // still working: its steps so far
  return out;
}

const Step = memo(function Step({ item, note }: { item: StepItem; note?: ReactNode }) {
  if (item.kind === "handoff")
    return (
      <div className="step">
        <span className="step-k">Handed over to</span>
        <b>{item.to}</b>
      </div>
    );
  if (item.kind === "memory")
    return (
      <div className="step" data-kind="memory">
        <span className="step-k">Agent noted</span>
        {item.entries.map(([k, v]) => (
          <span key={k} className="kv">
            {k} <b>{brief(v, 48)}</b>
          </span>
        ))}
      </div>
    );
  if (item.kind === "guard")
    return (
      <div className="step" data-kind="guard" title={item.why}>
        <span className="step-k">Stopped by</span>
        <b>{item.text}</b>
      </div>
    );
  return <Tool item={item} note={note} />;
});

export function ChatPane({ view, model, now, total, pinned, onFollow }: { view?: PairView; model: Model; now: number; total: number; pinned: boolean; onFollow(): void }) {
  const [tab, setTab] = useState<"chat" | "brief" | "services">("chat");
  const live = !model.run.recorded;
  const all = view ? thread(view.turns, view.pair.turns) : [];
  // On a live page what arrives while you watch is acted out in order, one thing after another; what was already
  // there when this conversation came into view is simply shown.
  const head = usePlayhead(
    view?.key ?? "",
    all.map((i) => i.kind === "user" || i.kind === "agent"),
    live,
  );
  const items = all.slice(0, head.shown);
  const caughtUp = head.shown >= all.length;
  const lastSaid = items.findLast((i) => i.kind === "user" || i.kind === "agent");
  // Until the last line has appeared the conversation is still going, whatever the run already knows.
  const status = view && view.status !== "queued" && !(caughtUp && head.settled) ? "live" : view?.status;
  const stick = useStick<HTMLDivElement>(`${view?.key}:${items.length}:${status}:${tab}:${!live && lastSaid && "text" in lastSaid ? reveal(lastSaid.text, ms(lastSaid.at), now).length : 0}`);
  if (!view) return null;

  const { person, pair } = view;
  const task = model.run.tasks.find((t) => t.id === pair.task_id);
  const goals = model.run.goals.filter((g) => task?.goal_ids.includes(g.id));
  const typing = status === "live" && caughtUp && head.settled ? (lastSaid?.kind === "user" ? "agent" : "user") : undefined;
  // The agent's steps since its last line already show it at work; only then is there no separate "working" row.
  const last = items.at(-1);
  const pendingSteps = Boolean(last && last.kind !== "user" && last.kind !== "agent");
  const nameOf = (speaker: string) => (speaker === "Your agent" ? (model.run.agent ?? speaker) : speaker);
  const agentName = nameOf(items.findLast((i) => i.kind === "agent")?.speaker ?? "Your agent");
  // Each turn with what the page needs beside it: whether its message is arriving now, and the outside-service calls
  // the agent made between the user's message and its reply (two computers' clocks, so a little slack either side).
  const arriving = (said: Item) => live && !head.settled && said === items.at(-1);
  let since = ms(pair.started_at) || Number.NEGATIVE_INFINITY;
  const rows = turnsOf(items).map((turn) => {
    let services: WatchServiceCall[] = [];
    if (turn.side === "user") since = ms(turn.at) - 1500;
    else {
      const until = turn.at ? ms(turn.at) + 1500 : Number.POSITIVE_INFINITY;
      services = (pair.services ?? []).filter((c) => ms(c.at) > since && ms(c.at) <= until);
      since = until;
    }
    return { turn, services };
  });

  // The moments the score points at, marked where they happened.
  const over = status === "passed" || status === "failed";
  const missed = over ? scoreOf(pair).filter((m) => !m.ok && m.at !== undefined) : [];
  const flagOf = (it: Item) => {
    const miss = "turn" in it ? missed.find((m) => m.at === it.turn) : undefined;
    return miss && <Flag miss={miss} />;
  };
  const see = (id: MeasureId) => document.querySelector(`.thread [data-measure="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });

  return (
    <section className="chat">
      <header className="chat-head">
        <Face person={person} size={42} />
        <div className="chat-who">
          <h1>{view.title}</h1>
          <p>
            <b>{person.name}</b>
            {person.behaviour !== person.name && `, ${person.behaviour.toLowerCase()}`} · Test {view.index + 1} of {total}
          </p>
        </div>
        {pinned && (
          <button type="button" className="btn" onClick={onFollow}>
            Back to live
          </button>
        )}
        <span className="pill" data-status={status}>
          <i className="dot" />
          {status && STATUS[status]}
        </span>
      </header>
      <div className="chat-tabs">
        <div className="seg" role="tablist" aria-label="What to show of this test">
          <button type="button" role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}>
            Conversation
          </button>
          <button type="button" role="tab" aria-selected={tab === "brief"} onClick={() => setTab("brief")}>
            What it checks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "services"}
            onClick={() => setTab("services")}
            title="Every call the agent made to an outside service, and what the simulated service answered"
          >
            Services{pair.services?.length ? ` ${pair.services.length}` : ""}
          </button>
        </div>
      </div>
      {tab === "brief" && (
        <div className="brief">
          {task?.opening && (
            <section>
              <h2>What {person.first} wants</h2>
              <p>{task.opening}</p>
            </section>
          )}
          <section>
            <h2>What must hold</h2>
            <ul>
              {goals.map((g) => (
                <li key={g.id}>{g.text}</li>
              ))}
            </ul>
          </section>
          {pair.kind === "fresh" && <p className="brief-note">Shuffled this round: another person tries this task.</p>}
        </div>
      )}
      {tab === "services" && <ServiceList calls={pair.services ?? []} live={status === "live"} />}
      <div className="thread" ref={stick.ref} onScroll={stick.onScroll} hidden={tab !== "chat"}>
        {rows.map(({ turn, services }, i) =>
          turn.side === "user" ? (
            <div key={i} className="turn" data-side="user">
              <Face person={person} size={34} />
              <div className="turn-body">
                <div className="turn-head">
                  <b>{person.name}</b>
                  <time>{clock(ms(turn.at))}</time>
                </div>
                <div className="bubble">
                  {live ? (
                    <SaidText text={turn.said.text} arriving={arriving(turn.said)} msPerWord={45} maxMs={1400} onGrow={stick.nudge} onDone={head.settle} />
                  ) : (
                    <Typed text={turn.said.text} shown={turn.said === lastSaid && status === "live" ? reveal(turn.said.text, ms(turn.said.at), now, 10, 700) : turn.said.text} />
                  )}
                  {flagOf(turn.said)}
                </div>
              </div>
            </div>
          ) : (
            <div key={i} className="turn" data-side="agent">
              <div className="turn-body">
                <div className="turn-head">
                  {turn.at && <time>{clock(ms(turn.at))}</time>}
                  <b>{nameOf(turn.speaker)}</b>
                </div>
                {(turn.steps.length > 0 || services.length > 0) && (
                  <div className="steps">
                    {turn.steps.map((step, k) => (
                      <Step key={k} item={step} note={flagOf(step)} />
                    ))}
                    {services.length > 0 && <Services calls={services} />}
                  </div>
                )}
                {turn.said ? (
                  <div className="bubble">
                    {live ? (
                      <SaidText text={turn.said.text} arriving={arriving(turn.said)} markdown msPerWord={32} maxMs={4200} onGrow={stick.nudge} onDone={head.settle} />
                    ) : (
                      <Typed markdown text={turn.said.text} shown={turn.said === lastSaid && status === "live" ? reveal(turn.said.text, ms(turn.said.at), now, 8, 900) : turn.said.text} />
                    )}
                    {flagOf(turn.said)}
                  </div>
                ) : (
                  status === "live" && (
                    <div className="bubble typing">
                      <Dots />
                    </div>
                  )
                )}
              </div>
              <AgentFace size={34} name={model.run.agent} />
            </div>
          ),
        )}
        {typing === "user" && (
          <div className="turn" data-side="user">
            <Face person={person} size={34} />
            <div className="turn-body">
              <div className="turn-head">
                <b>{person.name}</b>
                <time>typing</time>
              </div>
              <div className="bubble typing">
                <Dots />
              </div>
            </div>
          </div>
        )}
        {typing === "agent" && !pendingSteps && (
          <div className="turn" data-side="agent">
            <div className="turn-body">
              <div className="turn-head">
                <time>working</time>
                <b>{agentName}</b>
              </div>
              <div className="bubble typing">
                <Dots />
              </div>
            </div>
            <AgentFace size={34} name={model.run.agent} />
          </div>
        )}
        {status === "queued" && <div className="thread-note">{person.first} hasn't called yet.</div>}
        {status !== "queued" && status !== "live" && status !== "broken" && <div className="thread-note">{ending(pair.end_reason, person.first)}</div>}
        {status === "broken" && <Broke view={view} />}
        {status === "judging" && (
          <div className="thread-note judging">
            <Dots />
            The judge is reading the conversation
          </div>
        )}
        {(status === "passed" || status === "failed") && <Verdict view={view} onSee={see} />}
      </div>
    </section>
  );
}
