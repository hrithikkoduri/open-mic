// One test conversation: a simulated user (a person with a name and a manner) talking to the user's agent. It reads
// like a chat between people: who is typing, what the agent did between its lines, how it ended and the judge's verdict.
import { memo, useState } from "react";
import type { WatchRun, WatchServiceCall } from "@open-mic/core";
import { AgentFace, Check, Cross, Face } from "../face.tsx";
import { inline } from "../md.tsx";
import { useStick } from "../use-stick.ts";
import { clock, ms, reveal, type Model, type PairView } from "../view.ts";
import { brief, ServiceList, Services, Tool } from "./Calls.tsx";
import { Dots, Pane } from "./Pane.tsx";
import { usePlayhead } from "./playhead.ts";
import { SaidText, Typed } from "./Said.tsx";
import { againstTheMood, BLAME, ending, thread, type Item } from "./thread.ts";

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
  return <Tool item={item} />;
});

function Verdict({ view }: { view: PairView }) {
  const [open, setOpen] = useState(false);
  const { pair } = view;
  const passed = view.status === "passed";
  const mood = againstTheMood(passed, pair.end_reason, view.person.first);
  return (
    <div className="verdict" data-pass={passed}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>{passed ? "Passed" : "Failed"}</b>
        {!passed && pair.blame && <span className="blame">{BLAME[pair.blame] ?? pair.blame}</span>}
        <span className="by">the judge</span>
      </div>
      {pair.reason && <p>{inline(pair.reason)}</p>}
      {mood && <p className="verdict-mood">{mood}</p>}
      {pair.test_problem && <p className="test-problem">The test itself: {inline(pair.test_problem)}</p>}
      {pair.checks?.length ? (
        <ul className="checks">
          {pair.checks.map((c, i) => (
            <li key={i} data-status={c.status} title={c.why}>
              <span className="check-mark">{c.status === "met" ? <Check /> : c.status === "not_met" ? <Cross /> : <b className="bang">!</b>}</span>
              <span>
                {c.rule}
                {c.status !== "met" && <em>{c.status === "untestable" ? `Couldn't be judged: ${c.why}` : c.why}</em>}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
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

/** Why a test could not run, in plain words; the error itself is one click away. */
const whyBroke = (error: string) =>
  /credit|quota|billing|\b402\b/i.test(error)
    ? "The LLM account that pays for the simulated users and the judge has no credit left. Add credit there, then run the round again."
    : /\b(408|429|500|502|503|504|529)\b|overloaded|rate.?limit/i.test(error)
      ? "The LLM provider was overloaded or turning calls away when the simulated user or the judge needed it."
      : /timed? ?out/i.test(error)
        ? "Something on our side took too long to answer."
        : "Something on our side broke before the test could finish.";

function Broke({ view }: { view: PairView }) {
  const [open, setOpen] = useState(false);
  const error = view.pair.reason ?? "";
  return (
    <div className="verdict" data-broke>
      <div className="verdict-head">
        <b className="bang">!</b>
        <b>Couldn't run</b>
        <span className="by">not your agent's result</span>
      </div>
      <p>{whyBroke(error)} It doesn't count for or against your agent.</p>
      {error && (
        <>
          <button type="button" className="linkish" onClick={() => setOpen(!open)}>
            {open ? "Hide the error" : "Show the error"}
          </button>
          {open && <pre className="broke-error">{error}</pre>}
        </>
      )}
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
  const [tab, setTab] = useState<"chat" | "services">("chat");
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
  if (!view)
    return (
      <Pane area="chat" icon={<AgentFace size={24} />} title="Test conversations">
        <Empty run={model.run} model={model} />
      </Pane>
    );

  const { person, pair } = view;
  const task = model.run.tasks.find((t) => t.id === pair.task_id);
  const goals = model.run.goals.filter((g) => task?.goal_ids.includes(g.id));
  const typing = status === "live" && caughtUp && head.settled ? (lastSaid?.kind === "user" ? "agent" : "user") : undefined;
  // The agent's steps since its last line already show it at work; only then is there no separate "working" row.
  const last = items.at(-1);
  const pendingSteps = Boolean(last && last.kind !== "user" && last.kind !== "agent");
  const agentName = items.findLast((i) => i.kind === "agent")?.speaker ?? "Your agent";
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
          <span className="pill" data-status={status}>
            <i className="dot" />
            {status && STATUS[status]}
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
      <div className="chat-tabs">
        <div className="seg" role="tablist" aria-label="What to show of this test">
          <button type="button" role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}>
            Conversation
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "services"}
            onClick={() => setTab("services")}
            title="Every call your agent made to an outside service, and what the simulated service answered"
          >
            Services{pair.services?.length ? ` ${pair.services.length}` : ""}
          </button>
        </div>
      </div>
      {tab === "services" && <ServiceList calls={pair.services ?? []} live={status === "live"} />}
      <div className="thread" ref={stick.ref} onScroll={stick.onScroll} hidden={tab !== "chat"}>
        {rows.map(({ turn, services }, i) =>
          turn.side === "user" ? (
            <div key={i} className="turn" data-side="user">
              <Face person={person} size={36} />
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
                </div>
              </div>
            </div>
          ) : (
            <div key={i} className="turn" data-side="agent">
              <div className="turn-body">
                <div className="turn-head">
                  {turn.at && <time>{clock(ms(turn.at))}</time>}
                  <b>{turn.speaker}</b>
                </div>
                {(turn.steps.length > 0 || services.length > 0) && (
                  <div className="steps">
                    {turn.steps.map((step, k) => (
                      <Step key={k} item={step} />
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
                  </div>
                ) : (
                  status === "live" && (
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
        {status === "queued" && <div className="thread-note">{person.first} hasn't called yet.</div>}
        {status !== "queued" && status !== "live" && status !== "broken" && <div className="thread-note">{ending(pair.end_reason, person.first)}</div>}
        {status === "broken" && <Broke view={view} />}
        {status === "judging" && (
          <div className="thread-note judging">
            <Dots />
            The judge is reading the conversation
          </div>
        )}
        {(status === "passed" || status === "failed") && <Verdict view={view} />}
      </div>
    </Pane>
  );
}
