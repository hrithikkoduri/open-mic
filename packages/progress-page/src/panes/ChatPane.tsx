// One test conversation: a simulated user (a person with a name and a manner) talking to the user's agent. It reads
// like a chat between people: who is typing, what the agent did between its lines, how it ended and the judge's verdict.
import { memo, useEffect, useRef, useState } from "react";
import type { WatchRun, WatchServiceCall } from "@open-mic/core";
import { AgentFace, Check, Chevron, Cross, Face } from "../face.tsx";
import { inline, Markdown } from "../md.tsx";
import { useStick } from "../use-stick.ts";
import { clock, ms, reveal, type Model, type PairView } from "../view.ts";
import { Dots, Pane } from "./Pane.tsx";
import { BLAME, ending, thread, type Item } from "./thread.ts";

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

const brief = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const pretty = (s: string) => {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
};
const LONG = 6000;
const capped = (s: string) => (s.length > LONG ? `${s.slice(0, LONG)}\n… ${s.length - LONG} more characters` : s);

/** A tool the agent used. One line until it is opened; then what the agent sent and what came back. */
function Tool({ item }: { item: Extract<StepItem, { kind: "tool" }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tool" data-open={open || undefined}>
      <button type="button" className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? "Fold it away" : "Show what the agent sent and what came back"}>
        <Chevron />
        <span className="step-k">Used</span>
        <code>{item.tool}</code>
        {item.failed && <span className="svc-fault">failed</span>}
        {!open &&
          item.args.map(([k, v]) => (
            <span key={k} className="kv">
              {k} <b>{brief(v, 48)}</b>
            </span>
          ))}
      </button>
      {open && (
        <div className="tool-body">
          <span className="tool-label">Sent</span>
          {item.args.length ? <pre>{item.args.map(([k, v]) => `${k}: ${pretty(v)}`).join("\n")}</pre> : <p>Nothing</p>}
          <span className="tool-label">{item.failed ? "Failed with" : "Got back"}</span>
          {item.output === undefined ? <p>This agent's adapter doesn't report what its tools return.</p> : <pre>{capped(pretty(item.output))}</pre>}
        </div>
      )}
    </div>
  );
}

const ANSWERED: Record<string, string> = { pinned: "pinned reply", recorded: "recorded reply", llm: "written reply", no_brief: "no brief for this service", broken: "the simulated service broke" };

/** The calls the agent made to outside services while it worked on this reply, and how the simulated services answered. */
function Services({ calls }: { calls: WatchServiceCall[] }) {
  const [open, setOpen] = useState(false);
  const failed = calls.filter((c) => c.fault).length;
  return (
    <div className="tool" data-open={open || undefined}>
      <button type="button" className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open} title={open ? "Fold it away" : "Show each call and how the simulated service answered"}>
        <Chevron />
        <span className="step-k">Called</span>
        <b>
          {calls.length} outside service{calls.length === 1 ? "" : "s"}
        </b>
        {failed > 0 && <span className="svc-fault">{failed} made to fail</span>}
      </button>
      {open && (
        <ul className="svc">
          {calls.map((c, i) => (
            <li key={i}>
              <code>{c.method}</code>
              <b>{c.service}</b>
              <span className="svc-path">{c.path}</span>
              <span className="svc-status" data-ok={c.status < 400}>
                {c.status}
              </span>
              <span className="svc-by" data-fault={Boolean(c.fault) || undefined}>
                {c.fault ? `made to fail: ${c.fault.replace(/_/g, " ")}` : (ANSWERED[c.answered_by] ?? c.answered_by)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * What someone said. On a live page a message that arrives while you watch writes itself in; one that was already
 * there is just there. A recording is driven by its own clock, so it is handed the text to show.
 */
function SaidText({ text, arriving, markdown, msPerChar, maxMs, onGrow }: { text: string; arriving: boolean; markdown?: boolean; msPerChar: number; maxMs: number; onGrow(): void }) {
  const [elapsed, setElapsed] = useState(arriving ? 0 : Number.POSITIVE_INFINITY);
  useEffect(() => {
    if (!arriving) return;
    const start = performance.now();
    const total = Math.min(maxMs, text.length * msPerChar);
    const id = setInterval(() => {
      const e = performance.now() - start;
      setElapsed(e);
      onGrow();
      if (e >= total) clearInterval(id);
    }, 40);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- started once, when the message arrives
  }, []);
  const shown = reveal(text, 0, elapsed, msPerChar, maxMs);
  return markdown ? <Markdown text={shown} /> : <>{shown}</>;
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
  return (
    <div className="verdict" data-pass={passed}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>{passed ? "Passed" : "Failed"}</b>
        {!passed && pair.blame && <span className="blame">{BLAME[pair.blame] ?? pair.blame}</span>}
        <span className="by">the judge</span>
      </div>
      {pair.reason && <p>{inline(pair.reason)}</p>}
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
  /\b(408|429|500|502|503|504|529)\b|overloaded|rate.?limit/i.test(error)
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
  const items = view ? thread(view.turns, view.pair.turns) : [];
  const lastSaid = items.findLast((i) => i.kind === "user" || i.kind === "agent");
  const stick = useStick<HTMLDivElement>(`${view?.key}:${items.length}:${view?.status}:${lastSaid && "text" in lastSaid ? reveal(lastSaid.text, ms(lastSaid.at), now).length : 0}`);
  // On a live page, what was already said when this conversation came into view is simply shown; only what arrives
  // after that writes itself in.
  const live = !model.run.recorded;
  const saidCount = items.filter((i) => i.kind === "user" || i.kind === "agent").length;
  const known = useRef({ key: "", count: 0 });
  if (known.current.key !== (view?.key ?? "")) known.current = { key: view?.key ?? "", count: saidCount };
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
  // Each turn with what the page needs beside it: whether its message is arriving now, and the outside-service calls
  // the agent made between the user's message and its reply (two computers' clocks, so a little slack either side).
  let said = 0;
  let since = ms(pair.started_at) || Number.NEGATIVE_INFINITY;
  const rows = turnsOf(items).map((turn) => {
    const ordinal = turn.side === "user" || turn.said ? said++ : -1;
    let services: WatchServiceCall[] = [];
    if (turn.side === "user") since = ms(turn.at) - 1500;
    else {
      const until = turn.at ? ms(turn.at) + 1500 : Number.POSITIVE_INFINITY;
      services = (pair.services ?? []).filter((c) => ms(c.at) > since && ms(c.at) <= until);
      since = until;
    }
    return { turn, services, arriving: live && ordinal >= known.current.count };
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
        {rows.map(({ turn, services, arriving }, i) =>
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
                    <SaidText text={turn.said.text} arriving={arriving} msPerChar={10} maxMs={900} onGrow={stick.nudge} />
                  ) : turn.said === lastSaid && view.status === "live" ? (
                    reveal(turn.said.text, ms(turn.said.at), now, 10, 700)
                  ) : (
                    turn.said.text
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
                      <SaidText text={turn.said.text} arriving={arriving} markdown msPerChar={7} maxMs={3200} onGrow={stick.nudge} />
                    ) : (
                      <Markdown text={turn.said === lastSaid && view.status === "live" ? reveal(turn.said.text, ms(turn.said.at), now, 8, 900) : turn.said.text} />
                    )}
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
        {view.status !== "queued" && view.status !== "live" && view.status !== "broken" && <div className="thread-note">{ending(pair.end_reason, person.first)}</div>}
        {view.status === "broken" && <Broke view={view} />}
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
