// The conversation with the agent, as a conversation: what it says reads as prose, what it does folds into quiet
// "working" blocks under the step it was on, and what it asks is a card. Built from the same events the watch page
// shows (core watch.ts ClaudeEvent). The agent's own terminal is one switch away, for sign-in and anything a chat
// can't show.
import { useMemo, useState } from "react";
import type { ClaudeEvent } from "@open-mic/core";
import { Markdown } from "@watch/md.tsx";
import { useStick } from "@watch/use-stick.ts";
import { closeMarks, ms, reveal } from "@watch/view.ts";
import { Check, Chevron, ClaudeMark, Cloud, Prompt, Talk, Up } from "./icons.tsx";
import type { Driver } from "./sessions.ts";

type Tool = Extract<ClaudeEvent, { kind: "tool" }>;
type Block =
  | { kind: "user"; text: string; at: string }
  | { kind: "say"; text: string; at: string }
  | { kind: "work"; title?: string; why?: string; tools: Tool[]; at: string }
  | { kind: "ask"; question: string; at: string }
  | { kind: "moved"; at: string };

/** Events in the order they happened, with each run of tool calls gathered under the step it belongs to. */
export function blocks(events: ClaudeEvent[]): Block[] {
  const out: Block[] = [];
  for (const e of events) {
    const last = out.at(-1);
    if (e.kind === "user") out.push({ kind: "user", text: e.text, at: e.at });
    else if (e.kind === "say") out.push({ kind: "say", text: e.text, at: e.at });
    else if (e.kind === "moved") out.push({ kind: "moved", at: e.at });
    else if (e.kind === "status") out.push({ kind: "work", title: e.now, why: e.why, tools: [], at: e.at });
    else if (e.tool === "Ask") out.push({ kind: "ask", question: e.title.replace(/^Asked you:\s*/, ""), at: e.at });
    else if (last?.kind === "work") last.tools.push(e);
    else out.push({ kind: "work", tools: [e], at: e.at });
  }
  return out;
}

function Work({ block, active }: { block: Extract<Block, { kind: "work" }>; active: boolean }) {
  const [open, setOpen] = useState(false);
  const latest = block.tools.at(-1);
  const steps = block.tools.length;
  return (
    <div className={`work${active ? " active" : ""}`}>
      <button className="work-head" onClick={() => setOpen((o) => !o)} aria-expanded={open} disabled={!steps}>
        <span className="work-mark">{active ? <i className="spin" /> : <Check size={13} />}</span>
        <span className="work-title">{block.title ?? latest?.title ?? "Working"}</span>
        {steps > 0 && (
          <span className="work-count">
            {steps > 1 && `${steps} steps`}
            <span className={`caret${open ? " open" : ""}`}>
              <Chevron size={12} />
            </span>
          </span>
        )}
      </button>
      {block.why && <div className="work-why">{block.why.charAt(0).toUpperCase() + block.why.slice(1)}</div>}
      {!open && active && latest && block.title && <div className="work-latest">{latest.title}</div>}
      {open && (
        <ol className="work-steps">
          {block.tools.map((t, i) => (
            <li key={i}>
              <span>{t.title}</span>
              {(t.added || t.removed) && (
                <span className="delta">
                  {t.added ? <b className="add">+{t.added}</b> : null}
                  {t.removed ? <b className="rem">−{t.removed}</b> : null}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function Conversation({
  events,
  now,
  driver,
  where,
  waiting,
  terminal,
}: {
  events: ClaudeEvent[];
  now: number;
  driver: Driver;
  where: "laptop" | "playground";
  /** The agent asked something and nobody has answered yet. */
  waiting: boolean;
  terminal: React.ReactNode;
}) {
  const [mode, setMode] = useState<"chat" | "terminal">("chat");
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const list = useMemo(() => blocks(events), [events]);
  const stick = useStick<HTMLDivElement>(`${events.length}:${sent.length}`);
  const name = driver === "codex" ? "Codex" : "Claude Code";
  const last = list.at(-1);
  // What the agent is writing right now appears as it is written.
  const typing = last?.kind === "say" && now - ms(last.at) < 1700 ? closeMarks(reveal(last.text, ms(last.at), now)) : undefined;
  if (typing) queueMicrotask(stick.nudge);

  const send = () => {
    if (!draft.trim()) return;
    setSent((s) => [...s, draft.trim()]);
    setDraft("");
  };

  return (
    <section className="convo">
      <header className="pane-head">
        <span className="who">
          {driver === "claude" && <ClaudeMark />}
          <b>{name}</b>
          <span className="who-where">{where === "playground" ? "on the playground computer" : "on this Mac"}</span>
        </span>
        <div className="segmented icons" role="radiogroup" aria-label="Show">
          <button role="radio" aria-checked={mode === "chat"} onClick={() => setMode("chat")} title="Conversation">
            <Talk />
          </button>
          <button role="radio" aria-checked={mode === "terminal"} onClick={() => setMode("terminal")} title={`${name}'s own terminal`}>
            <Prompt />
          </button>
        </div>
      </header>

      {mode === "terminal" ? (
        <div className="convo-terminal">{terminal}</div>
      ) : (
        <>
          <div className="stream" ref={stick.ref} onScroll={stick.onScroll}>
            <div className="stream-in">
              {list.map((b, i) => {
                const isLast = i === list.length - 1;
                if (b.kind === "user")
                  return (
                    <div key={i} className="msg you">
                      <div className="bubble">{b.text}</div>
                    </div>
                  );
                if (b.kind === "say")
                  return (
                    <div key={i} className="msg agent">
                      <Markdown text={isLast && typing !== undefined ? typing : b.text} />
                    </div>
                  );
                if (b.kind === "ask")
                  return (
                    <div key={i} className={`ask${isLast && waiting ? " open" : ""}`}>
                      <div className="ask-label">{name} asked</div>
                      <div className="ask-q">{b.question}</div>
                      {isLast && waiting && <div className="ask-hint">Answer below. It waits for you.</div>}
                    </div>
                  );
                if (b.kind === "moved")
                  return (
                    <div key={i} className="moved">
                      <Cloud size={14} />
                      <span>
                        Moved to the playground computer on Runta. <em>It keeps working if this Mac sleeps.</em>
                      </span>
                    </div>
                  );
                return <Work key={i} block={b} active={isLast && !waiting} />;
              })}
              {sent.map((text, i) => (
                <div key={`s${i}`} className="msg you pending">
                  <div className="bubble">{text}</div>
                  <div className="pending-note">Not sent: this is the sample run</div>
                </div>
              ))}
            </div>
          </div>
          <form
            className={`composer${waiting ? " wanted" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              rows={1}
              value={draft}
              placeholder={waiting ? `Answer ${name}…` : `Message ${name}…`}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <button className="send" disabled={!draft.trim()} aria-label="Send">
              <Up />
            </button>
          </form>
        </>
      )}
    </section>
  );
}
