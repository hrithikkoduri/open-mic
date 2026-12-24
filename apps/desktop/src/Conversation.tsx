// The conversation with the agent, as a conversation: what it says reads as prose, what it does folds into quiet
// "working" blocks under the step it was on, and what it asks is a card. Built from the same events the watch page
// shows (core watch.ts ClaudeEvent). The agent's own terminal is one switch away, for sign-in and anything a chat
// can't show.
import { useEffect, useMemo, useState } from "react";
import type { ClaudeEvent } from "@open-mic/core";
import { Markdown } from "@watch/md.tsx";
import { useStick } from "@watch/use-stick.ts";
import { closeMarks, ms, reveal } from "@watch/view.ts";
import { Check, Chevron, Prompt, Talk, Up } from "./icons.tsx";
import { AgentLogo, Place } from "./logos.tsx";
import type { Driver } from "./sessions.ts";

type Tool = Extract<ClaudeEvent, { kind: "tool" }>;
type Block =
  | { kind: "user"; text: string; at: string }
  | { kind: "say"; text: string; at: string }
  | { kind: "work"; title?: string; why?: string; tools: Tool[]; at: string }
  | { kind: "ask"; question: string; at: string; options?: string[]; answer?: string }
  | { kind: "moved"; at: string };

/** Events in the order they happened, with each run of tool calls gathered under the step it belongs to. */
function blocks(all: ClaudeEvent[]): Block[] {
  const out: Block[] = [];
  // Looking in on a round is only worth a line while it is what's going on.
  const events = all.filter((e, i) => !(e.kind === "tool" && e.tool === "round_status" && i < all.length - 1));
  for (const e of events) {
    const last = out.at(-1);
    if (e.kind === "user") out.push({ kind: "user", text: e.text, at: e.at });
    else if (e.kind === "say") out.push({ kind: "say", text: e.text, at: e.at });
    else if (e.kind === "moved") out.push({ kind: "moved", at: e.at });
    else if (e.kind === "status") out.push({ kind: "work", title: e.now, why: e.why, tools: [], at: e.at });
    else if (e.tool === "Ask") out.push({ kind: "ask", question: e.title.replace(/^Asked you:\s*/, ""), at: e.at, options: e.options, answer: e.answer });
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
  terminalNeeded = false,
  quiet = false,
  placeholder,
  empty,
  behind,
  onSend,
  onPick,
}: {
  events: ClaudeEvent[];
  now: number;
  driver: Driver;
  where: "laptop" | "playground";
  /** The agent asked something and nobody has answered yet. */
  waiting: boolean;
  /** The agent's own terminal: always there, shown when asked for or needed. */
  terminal: React.ReactNode;
  /** The agent waits at something only its terminal can answer (trusting the folder, signing in). */
  terminalNeeded?: boolean;
  /** A live session that has said nothing yet: its terminal is all there is to see. */
  quiet?: boolean;
  /** What the message box says before anything is typed. */
  placeholder?: string;
  /** What shows before the first message. */
  empty?: React.ReactNode;
  /** The second agent, which plays the tests: its own thread, and whether it is on something now. */
  behind?: { thread: React.ReactNode; busy: boolean };
  /** Sends a message to the agent. Without it (the sample run) a message is only shown. */
  onSend?: (text: string) => void;
  /** Picks one of a question's choices, by its place in the list. */
  onPick?: (index: number) => void;
}) {
  const [choice, setChoice] = useState<"chat" | "terminal" | undefined>();
  const [side, setSide] = useState<"you" | "tests">("you");
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<Array<{ text: string; at: number }>>([]);
  const [picked, setPicked] = useState<string>();
  const list = useMemo(() => blocks(events), [events]);
  const name = driver === "codex" ? "Codex" : "Claude Code";
  // The terminal shows itself when the agent needs it, and steps back when it no longer does.
  useEffect(() => setChoice(undefined), [terminalNeeded]);
  const mode = choice ?? (terminalNeeded || quiet ? "terminal" : "chat");
  // A message stays "sending" until the agent's own log shows it.
  const heard = (m: { text: string; at: number }) => events.some((e) => e.kind === "user" && ms(e.at) >= m.at - 2000 && e.text.trim() === m.text);
  const pending = onSend ? sent.filter((m) => !heard(m)) : sent;
  const stick = useStick<HTMLDivElement>(`${events.length}:${pending.length}:${mode}`);
  const last = list.at(-1);
  // What the agent is writing right now appears as it is written.
  const typing = last?.kind === "say" && now - ms(last.at) < 1700 ? closeMarks(reveal(last.text, ms(last.at), now)) : undefined;
  if (typing) queueMicrotask(stick.nudge);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    setSent((s) => [...s, { text, at: Date.now() }]);
    setDraft("");
    onSend?.(text);
  };
  const pick = (index: number, label: string) => {
    setPicked(label);
    onPick?.(index);
    // If the choice didn't land, the question is still on the agent's own screen: show it.
    setTimeout(() => setChoice((c) => c ?? (document.querySelector(".ask.open") ? "terminal" : c)), 6000);
  };

  return (
    <section className="convo">
      <header className="pane-head">
        <span className="who">
          <AgentLogo driver={driver} />
          <b>{name}</b>
          <span
            className="place"
            title={
              where === "playground" ? `${name} runs on the playground computer on Runta. Closing this app doesn't stop it.` : `${name} runs on this Mac. It moves to Runta when you approve the plan.`
            }
          >
            <Place at={where} size={12} /> {where === "playground" ? "On Runta" : "On this Mac"}
          </span>
        </span>
        <div className="segmented icons" role="radiogroup" aria-label="Show" hidden={Boolean(behind) && side === "tests"}>
          <button role="radio" aria-checked={mode === "chat"} onClick={() => setChoice("chat")} title="Conversation">
            <Talk />
          </button>
          <button role="radio" aria-checked={mode === "terminal"} onClick={() => setChoice("terminal")} title={`${name}'s own terminal`}>
            <Prompt />
          </button>
        </div>
      </header>
      {behind && (
        <nav className="threads" role="tablist" aria-label="Which one to watch">
          <button role="tab" aria-selected={side === "you"} onClick={() => setSide("you")}>
            Talking to you
            {side === "tests" && (terminalNeeded || waiting) && <i className="yours-dot" title="It is waiting for you" />}
          </button>
          <button role="tab" aria-selected={side === "tests"} onClick={() => setSide("tests")}>
            Playing the tests
            {behind.busy && <i className="busy-dot" title="It is on something now" />}
          </button>
        </nav>
      )}
      {behind && side === "tests" && behind.thread}

      <div className="convo-body" hidden={Boolean(behind) && side === "tests"}>
        <div className={`convo-terminal${mode === "terminal" ? "" : " off"}`}>
          {(terminalNeeded || quiet) && mode === "terminal" && (
            <div className="terminal-why">
              {terminalNeeded ? `${name} is waiting for you here. Answer it, and the conversation comes back.` : `${name} is starting. What it says shows as a conversation in a moment.`}
            </div>
          )}
          <div className="terminal-slot">{terminal}</div>
        </div>
        <div className={`convo-chat${mode === "chat" ? "" : " off"}`}>
          <div className="stream" ref={stick.ref} onScroll={stick.onScroll}>
            <div className="stream-in">
              {!list.length && !pending.length && empty}
              {!list.length && !pending.length && !empty && (
                <div className="stream-empty">
                  <AgentLogo driver={driver} size={22} />
                  <b>{name} is getting started</b>
                  <span>What it says and does shows here as it goes.</span>
                </div>
              )}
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
                if (b.kind === "ask") {
                  const open = isLast && waiting;
                  return (
                    <div key={i} className={`ask${open ? " open" : ""}`}>
                      <div className="ask-label">{name} asked</div>
                      <div className="ask-q">{b.question}</div>
                      {open && b.options && onPick && (
                        <div className="ask-options">
                          {b.options.map((o, k) => (
                            <button key={k} className="btn" disabled={Boolean(picked)} onClick={() => pick(k, o)}>
                              {o}
                            </button>
                          ))}
                        </div>
                      )}
                      {open && <div className="ask-hint">{picked ? `Sent: ${picked}` : b.options && onPick ? "Pick one, or switch to the terminal for more." : "It waits for your answer."}</div>}
                      {!open && b.answer && b.answer !== "answered" && <div className="ask-answer">{b.answer}</div>}
                    </div>
                  );
                }
                if (b.kind === "moved")
                  return (
                    <div key={i} className="moved">
                      <Place at="playground" size={14} />
                      <span>
                        Moved to Runta. <em>From here it keeps working with this app closed, or this Mac asleep.</em>
                      </span>
                    </div>
                  );
                return <Work key={i} block={b} active={isLast && !waiting} />;
              })}
              {pending.map((m, i) => (
                <div key={`s${i}`} className="msg you pending">
                  <div className="bubble">{m.text}</div>
                  <div className="pending-note">{onSend ? "Sending…" : "Not sent: this is the sample run"}</div>
                </div>
              ))}
            </div>
          </div>
          {terminalNeeded && (
            <button className="needs-you" onClick={() => setChoice("terminal")}>
              {name} is waiting for you in its terminal <Prompt size={14} />
            </button>
          )}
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
              placeholder={waiting ? `Answer ${name}…` : (placeholder ?? `Message ${name}…`)}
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
        </div>
      </div>
    </section>
  );
}
