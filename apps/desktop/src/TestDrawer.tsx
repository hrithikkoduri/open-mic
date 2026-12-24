// One test, opened: who the simulated user was, the verdict with the judge's reasons, and the conversation itself,
// with what the agent did between its lines (handoffs, tool calls).
import { useEffect, useRef } from "react";
import type { MeasureId } from "@open-mic/core";
import { AgentFace, Face } from "@watch/face.tsx";
import { Markdown } from "@watch/md.tsx";
import { ending, thread, type Item } from "@watch/panes/thread.ts";
import { scoreOf, type PairView } from "@watch/view.ts";
import { Back, Chevron, Wrench } from "./icons.tsx";
import { ScoreCard } from "./Score.tsx";

/** step: to the test before (-1) or after (+1) this one in its round; the arrow keys do the same. */
export function TestDrawer({ p, agent, place, onStep, onClose }: { p?: PairView; agent: string; place?: string; onStep(by: -1 | 1): void; onClose(): void }) {
  useEffect(() => {
    if (!p) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onStep(-1);
      if (e.key === "ArrowRight") onStep(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [p, onStep, onClose]);
  const body = useRef<HTMLDivElement>(null);
  if (!p) return null;
  const items = thread(p.turns, p.pair.turns);
  const over = p.status === "passed" || p.status === "failed";
  // The moments the score points at, marked where they happened.
  const missed = over ? scoreOf(p.pair).filter((s) => !s.ok && s.at !== undefined) : [];
  const missAt = (it: Item) => ("turn" in it ? missed.find((s) => s.at === it.turn) : undefined);
  const see = (id: MeasureId) => body.current?.querySelector(`[data-measure="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`${p.person.name}: ${p.title}`} key={p.key}>
        <header className="drawer-head">
          <Face person={p.person} size={44} />
          <div>
            <b>{p.person.name}</b>
            <span>{p.person.behaviour}</span>
          </div>
          <span className="drawer-nav">
            {place && <em>{place}</em>}
            <button className="btn ghost small" onClick={() => onStep(-1)} title="The test before (←)" aria-label="The test before">
              <Back size={14} />
            </button>
            <button className="btn ghost small" onClick={() => onStep(1)} title="The next test (→)" aria-label="The next test">
              <Chevron size={14} />
            </button>
          </span>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="drawer-body" ref={body}>
          <h2>{p.title}</h2>
          {over && <ScoreCard p={p} onSee={see} />}
          <div className="eyebrow">The conversation</div>
          <div className="chat">
            {items.map((it, i) => {
              const miss = missAt(it);
              const flagged = miss ? ` flagged ${miss.say}` : "";
              const note = miss && <span className={`flag ${miss.say}`}>{miss.text}</span>;
              if (it.kind === "user")
                return (
                  <div key={i} className={`line them${flagged}`} data-measure={miss?.id}>
                    <Face person={p.person} size={26} />
                    <div className="bubble">
                      {it.text}
                      {note}
                    </div>
                  </div>
                );
              if (it.kind === "agent")
                return (
                  <div key={i} className={`line agent${flagged}`} data-measure={miss?.id}>
                    <div className="bubble">
                      <span className="speaker">{it.speaker}</span>
                      <Markdown text={it.text} />
                      {note}
                    </div>
                    <AgentFace size={26} name={agent} />
                  </div>
                );
              if (it.kind === "handoff")
                return (
                  <div key={i} className="aside">
                    Handed over to {it.to}
                  </div>
                );
              if (it.kind === "tool")
                return (
                  <div key={i} className={`did${it.failed ? " failed" : ""}${flagged}`} data-measure={miss?.id}>
                    <Wrench size={13} />
                    <div>
                      <code>{it.tool}</code>
                      {it.args.map(([k, v]) => (
                        <span key={k}>
                          {k}: <b>{v}</b>
                        </span>
                      ))}
                      {note}
                    </div>
                  </div>
                );
              if (it.kind === "guard")
                return (
                  <div key={i} className="aside">
                    Guardrail: {it.text}
                  </div>
                );
              return null;
            })}
            {over && <div className="aside end">{ending(p.pair.end_reason, p.person.first)}</div>}
            {!over && (
              <div className="line agent">
                <div className="bubble typing">
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
                <AgentFace size={26} name={agent} />
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
