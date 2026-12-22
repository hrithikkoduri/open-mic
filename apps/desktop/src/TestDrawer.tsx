// One test, opened: who the simulated user was, the verdict with the judge's reasons, and the conversation itself,
// with what the agent did between its lines (handoffs, tool calls).
import { useEffect } from "react";
import { AgentFace, Face } from "@watch/face.tsx";
import { Markdown } from "@watch/md.tsx";
import { BLAME, ending, thread } from "@watch/panes/thread.ts";
import type { PairView } from "@watch/view.ts";
import { Check, Cross, Wrench } from "./icons.tsx";

function Verdict({ p }: { p: PairView }) {
  if (p.status !== "passed" && p.status !== "failed") return null;
  const passed = p.status === "passed";
  return (
    <section className={`verdict ${p.status}`}>
      <div className="verdict-head">
        <span className="verdict-mark">{passed ? <Check /> : <Cross />}</span>
        <b>{passed ? "Passed" : "Didn't pass"}</b>
        {!passed && p.pair.blame && <span className="chip">{BLAME[p.pair.blame] ?? p.pair.blame}</span>}
      </div>
      {p.pair.reason && <p>{p.pair.reason}</p>}
      {p.pair.checks && (
        <ul className="checks">
          {p.pair.checks.map((c, i) => (
            <li key={i} className={c.status}>
              <span>{c.status === "met" ? <Check size={12} /> : c.status === "not_met" ? <Cross size={12} /> : "–"}</span>
              <div>
                <b>{c.rule}</b>
                <em>{c.why}</em>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TestDrawer({ p, onClose }: { p?: PairView; onClose(): void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  if (!p) return null;
  const items = thread(p.turns, p.pair.turns);
  const over = p.status === "passed" || p.status === "failed";
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label={`${p.person.name}: ${p.title}`}>
        <header className="drawer-head">
          <Face person={p.person} size={44} />
          <div>
            <b>{p.person.name}</b>
            <span>{p.person.behaviour}</span>
          </div>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="drawer-body">
          <h2>{p.title}</h2>
          <Verdict p={p} />
          <div className="eyebrow">The conversation</div>
          <div className="chat">
            {items.map((it, i) => {
              if (it.kind === "user")
                return (
                  <div key={i} className="line them">
                    <Face person={p.person} size={26} />
                    <div className="bubble">{it.text}</div>
                  </div>
                );
              if (it.kind === "agent")
                return (
                  <div key={i} className="line agent">
                    <div className="bubble">
                      <span className="speaker">{it.speaker}</span>
                      <Markdown text={it.text} />
                    </div>
                    <AgentFace size={26} />
                  </div>
                );
              if (it.kind === "handoff") return <div key={i} className="aside">Handed over to {it.to}</div>;
              if (it.kind === "tool")
                return (
                  <div key={i} className={`aside tool${it.failed ? " failed" : ""}`}>
                    <Wrench size={12} />
                    <code>{it.tool}</code>
                    {it.args.map(([k, v]) => (
                      <span key={k}>
                        {k}: <b>{v}</b>
                      </span>
                    ))}
                  </div>
                );
              if (it.kind === "guard") return <div key={i} className="aside">Guardrail: {it.text}</div>;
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
                <AgentFace size={26} />
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
