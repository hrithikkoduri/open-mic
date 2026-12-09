// One test conversation: a simulated user (a person with a name and a manner) talking to the user's agent. It reads
// like a chat between people: who is typing, what the agent did between its lines, how it ended and the judge's verdict.
import { memo, useState } from "react";
import type { WatchRun } from "@agent-playground/core";
import { AgentFace, Check, Cross, Face } from "../face.tsx";
import { inline, Markdown } from "../md.tsx";
import { useStick } from "../use-stick.ts";
import { ms, reveal, type Model, type PairView } from "../view.ts";
import { Dots, Pane } from "./Pane.tsx";
import { BLAME, ending, thread, type Item } from "./thread.ts";

const STATUS: Record<PairView["status"], string> = { queued: "Waiting", live: "Live", judging: "Being judged", passed: "Passed", failed: "Failed" };

const brief = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const Step = memo(function Step({ item }: { item: Exclude<Item, { kind: "user" | "agent" }> }) {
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
          <Face key={i} person={p} size={40} />
        ))}
      </div>
      <b>{run.personas.length} simulated users are getting ready</b>
      <p>When the first round starts, each one talks to your agent here, live.</p>
    </div>
  );
}

export function ChatPane({ view, model, now, total, pinned, onFollow }: { view?: PairView; model: Model; now: number; total: number; pinned: boolean; onFollow(): void }) {
  const items = view ? thread(view.turns, view.pair.turns) : [];
  const lastSaid = items.findLast((i) => i.kind === "user" || i.kind === "agent");
  const stick = useStick<HTMLDivElement>(`${view?.key}:${items.length}:${view?.status}:${lastSaid && "text" in lastSaid ? reveal(lastSaid.text, ms(lastSaid.at), now).length : 0}`);
  if (!view)
    return (
      <Pane area="chat" icon={<AgentFace size={20} />} title="Test conversations">
        <Empty run={model.run} model={model} />
      </Pane>
    );

  const { person, pair } = view;
  const task = model.run.tasks.find((t) => t.id === pair.task_id);
  const goals = model.run.goals.filter((g) => task?.goal_ids.includes(g.id));
  const typing = view.status === "live" ? (lastSaid?.kind === "user" ? "agent" : "user") : undefined;

  return (
    <Pane
      area="chat"
      icon={<Face person={person} size={20} />}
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
      <div className="brief">
        <div className="brief-top">
          <b>{view.title}</b>
          <span>
            Test {view.index + 1} of {total} · {pair.kind === "core" ? "runs every round" : "new this round"}
          </span>
        </div>
        {task?.opening && <p>{task.opening}</p>}
        {goals.length > 0 && (
          <p className="brief-goals" title={goals.map((g) => g.text).join("\n")}>
            <span>Checks</span>
            {goals.map((g) => g.text).join(" · ")}
          </p>
        )}
      </div>
      <div className="thread" ref={stick.ref} onScroll={stick.onScroll}>
        {items.map((item, i) =>
          item.kind === "user" ? (
            <div key={i} className="msg" data-side="user">
              <Face person={person} size={26} />
              <div className="bubble">{item === lastSaid && view.status === "live" ? reveal(item.text, ms(item.at), now, 10, 700) : item.text}</div>
            </div>
          ) : item.kind === "agent" ? (
            <div key={i} className="msg" data-side="agent">
              <div className="bubble">
                <span className="speaker">{item.speaker}</span>
                <Markdown text={item === lastSaid && view.status === "live" ? reveal(item.text, ms(item.at), now, 8, 900) : item.text} />
              </div>
              <AgentFace size={26} />
            </div>
          ) : (
            <Step key={i} item={item} />
          ),
        )}
        {typing === "user" && (
          <div className="msg typing" data-side="user">
            <Face person={person} size={26} />
            <div className="bubble">
              <Dots />
              <span>{person.first} is typing</span>
            </div>
          </div>
        )}
        {typing === "agent" && (
          <div className="msg typing" data-side="agent">
            <div className="bubble">
              <Dots />
              <span>Your agent is working</span>
            </div>
            <AgentFace size={26} />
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
