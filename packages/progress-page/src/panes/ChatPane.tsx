// One test conversation: a simulated user (a person with a name and a manner) talking to the user's agent. It reads
// like a chat between people: who is typing, what the agent did between its lines, how it ended and the judge's verdict.
import { memo, useState } from "react";
import type { WatchRun } from "@agent-playground/core";
import { AgentFace, Check, Cross, Face } from "../face.tsx";
import { inline, Markdown } from "../md.tsx";
import { useStick } from "../use-stick.ts";
import { clock, ms, reveal, type Model, type PairView } from "../view.ts";
import { Dots, Pane } from "./Pane.tsx";
import { BLAME, ending, thread, type Item } from "./thread.ts";

const STATUS: Record<PairView["status"], string> = { queued: "Waiting", live: "Live", judging: "Being judged", passed: "Passed", failed: "Failed" };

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

const brief = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const Step = memo(function Step({ item }: { item: StepItem }) {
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
  return (
    <div className="step" data-kind="tool">
      <span className="step-k">Used</span>
      <code>{item.tool}</code>
      {item.args.map(([k, v]) => (
        <span key={k} className="kv" title={v}>
          {k} <b>{brief(v, 48)}</b>
        </span>
      ))}
      {item.output && (
        <div className="step-out" title={item.output}>
          {item.output}
        </div>
      )}
    </div>
  );
});

function Verdict({ view }: { view: PairView }) {
  const [open, setOpen] = useState(false);
  const { pair } = view;
  const passed = view.status === "passed";
  return (
    <div className="verdict" data-pass={passed}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>{passed ? "Passed" : "Failed"}</b>
        {!passed && pair.blame && <span className="blame">{BLAME[pair.blame] ?? pair.blame}</span>}
        <span className="by">the judge</span>
      </div>
      {pair.reason && <p>{inline(pair.reason)}</p>}
      {pair.evidence?.length ? (
        <>
          <button type="button" className="linkish" onClick={() => setOpen(!open)}>
            {open ? "Hide the evidence" : `Show the evidence (${pair.evidence.length})`}
          </button>
          {open && (
            <ul className="evidence">
              {pair.evidence.map((q, i) => (
                <li key={i}>{inline(q.replace(/^"|"$/g, ""))}</li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}

function Empty({ run, model }: { run: WatchRun; model: Model }) {
  // Before the first round: the people who are about to call.
  const cast = run.personas.map((p) => model.person(run.tasks.find((t) => run.played[t.id] === p.id)?.id ?? run.tasks[0]?.id ?? "", p.id));
  return (
    <div className="chat-empty">
      <div className="cast">
        {cast.map((p, i) => (
          <Face key={i} person={p} size={52} />
        ))}
      </div>
      <b>{run.personas.length} simulated users are getting ready</b>
      <p>When the first round starts, each one talks to your agent here, live.</p>
    </div>
  );
}

export function ChatPane({ view, model, now, total, pinned, onFollow }: { view?: PairView; model: Model; now: number; total: number; pinned: boolean; onFollow(): void }) {
  const [briefOpen, setBriefOpen] = useState(false);
  const items = view ? thread(view.turns, view.pair.turns) : [];
  const lastSaid = items.findLast((i) => i.kind === "user" || i.kind === "agent");
  const stick = useStick<HTMLDivElement>(`${view?.key}:${items.length}:${view?.status}:${lastSaid && "text" in lastSaid ? reveal(lastSaid.text, ms(lastSaid.at), now).length : 0}`);
  if (!view)
    return (
      <Pane area="chat" icon={<AgentFace size={24} />} title="Test conversations">
        <Empty run={model.run} model={model} />
      </Pane>
    );

  const { person, pair } = view;
  const task = model.run.tasks.find((t) => t.id === pair.task_id);
  const goals = model.run.goals.filter((g) => task?.goal_ids.includes(g.id));
  const typing = view.status === "live" ? (lastSaid?.kind === "user" ? "agent" : "user") : undefined;
  // The agent's steps since its last line already show it at work; only then is there no separate "working" row.
  const last = items.at(-1);
  const pendingSteps = Boolean(last && last.kind !== "user" && last.kind !== "agent");
  const agentName = items.findLast((i) => i.kind === "agent")?.speaker ?? "Your agent";

  return (
    <Pane
      area="chat"
      icon={<Face person={person} size={24} />}
      title={
        <>
          {person.name}
          <span className="tab-sub">{person.behaviour}</span>
        </>
      }
      meta={
        <>
          {pinned && (
            <button type="button" className="chip-btn" onClick={onFollow}>
              Follow live
            </button>
          )}
          <span className="pill" data-status={view.status}>
            <i className="dot" />
            {STATUS[view.status]}
          </span>
        </>
      }
    >
      {/* One line until it is opened, so the conversation keeps the room. */}
      <button
        type="button"
        className="brief"
        data-open={briefOpen || undefined}
        onClick={() => setBriefOpen(!briefOpen)}
        title={briefOpen ? "Fold the task away" : "Show the whole task and what it checks"}
      >
        <span className="brief-top">
          <b>{view.title}</b>
          <span>
            Test {view.index + 1} of {total} · {pair.kind === "core" ? "every round" : "shuffled this round"}
          </span>
        </span>
        {task?.opening && <span className="brief-want">{task.opening}</span>}
        {briefOpen && goals.length > 0 && (
          <span className="brief-goals">
            <span>Checks</span>
            {goals.map((g) => g.text).join(" · ")}
          </span>
        )}
      </button>
      <div className="thread" ref={stick.ref} onScroll={stick.onScroll}>
        {turnsOf(items).map((turn, i) =>
          turn.side === "user" ? (
            <div key={i} className="turn" data-side="user">
              <Face person={person} size={36} />
              <div className="turn-body">
                <div className="turn-head">
                  <b>{person.name}</b>
                  <time>{clock(ms(turn.at))}</time>
                </div>
                <div className="bubble">{turn.said === lastSaid && view.status === "live" ? reveal(turn.said.text, ms(turn.said.at), now, 10, 700) : turn.said.text}</div>
              </div>
            </div>
          ) : (
            <div key={i} className="turn" data-side="agent">
              <div className="turn-body">
                <div className="turn-head">
                  {turn.at && <time>{clock(ms(turn.at))}</time>}
                  <b>{turn.speaker}</b>
                </div>
                {turn.steps.length > 0 && (
                  <div className="steps">
                    {turn.steps.map((step, k) => (
                      <Step key={k} item={step} />
                    ))}
                  </div>
                )}
                {turn.said ? (
                  <div className="bubble">
                    <Markdown text={turn.said === lastSaid && view.status === "live" ? reveal(turn.said.text, ms(turn.said.at), now, 8, 900) : turn.said.text} />
                  </div>
                ) : (
                  view.status === "live" && (
                    <div className="bubble typing">
                      <Dots />
                    </div>
                  )
                )}
              </div>
              <AgentFace size={36} />
            </div>
          ),
        )}
        {typing === "user" && (
          <div className="turn" data-side="user">
            <Face person={person} size={36} />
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
            <AgentFace size={36} />
          </div>
        )}
        {view.status === "queued" && <div className="thread-note">{person.first} hasn't called yet.</div>}
        {view.status !== "queued" && view.status !== "live" && <div className="thread-note">{ending(pair.end_reason, person.first)}</div>}
        {view.status === "judging" && (
          <div className="thread-note judging">
            <Dots />
            The judge is reading the conversation
          </div>
        )}
        {(view.status === "passed" || view.status === "failed") && <Verdict view={view} />}
      </div>
    </Pane>
  );
}
