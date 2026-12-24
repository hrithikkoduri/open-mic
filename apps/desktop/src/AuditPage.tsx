// One agent's audit. On the right, what was found and which sessions test it; on the left, the coding agent that read the
// code, to ask about anything else. What it finds joins the list.
import { useEffect, useState, type ReactNode } from "react";
import type { AuditRecord, Picked } from "@open-mic/audit";
import type { ClaudeEvent } from "@open-mic/core";
import { AgentFace } from "@watch/face.tsx";
import { AgentFacts } from "./AgentFacts.tsx";
import { Conversation } from "./Conversation.tsx";
import { Reader } from "./DocsTab.tsx";
import { SessionLink } from "./Findings.tsx";
import { Back, Reload } from "./icons.tsx";
import { AgentLogo } from "./logos.tsx";
import { PoweredByRunta } from "./RuntaBadge.tsx";
import { PickBar, PickList, usePicks } from "./Picks.tsx";
import type { Driver, Session } from "./sessions.ts";
import { TopBar } from "./TopBar.tsx";

export interface AuditPageProps {
  /** The agent's folder, or its repo while it is being read. */
  name: string;
  /** Undefined until the agent has been read. */
  audit?: AuditRecord;
  /** What an older version wrote about it, when that is all there is. */
  report?: string;
  /** The agent is being read now: the files opened so far. */
  reading?: string[];
  sessions: Session[];
  driver: Driver;
  /** The conversation with the coding agent about this audit. */
  events: ClaudeEvent[];
  /** Questions to offer before the first one is asked. */
  suggestions: string[];
  /** The finding that just joined the list. */
  added?: number;
  /** The coding agent is starting from the website's audit, and hasn't spoken yet. */
  pickingUp?: boolean;
  /** The code has moved on since it was read. */
  changed?: boolean;
  terminal: ReactNode;
  terminalNeeded?: boolean;
  /** Something went wrong, in words. */
  problem?: string;
  onRead(): void;
  onAsk(question: string): void;
  onPick?(index: number): void;
  onTest(p: Picked): void;
  onOpen(s: Session): void;
  onBack(): void;
  onShutdown?(): void;
}

/** The agent, and what to pick from it. */
function Audited({ audit, others, ...p }: AuditPageProps & { audit: AuditRecord; others: ReactNode }) {
  const picks = usePicks(audit);
  return (
    <div className="audit">
      <header>
        <AgentFace size={64} name={audit.agent.name} />
        <div>
          <h1>{audit.agent.name}</h1>
          <p>{audit.agent.about}</p>
        </div>
      </header>
      <section>
        <div className="section-head">
          <h2>What should we test?</h2>
          <button className="link" onClick={() => picks.pickAll(!picks.all)}>
            {picks.all ? "Clear all" : "Pick everything"}
          </button>
        </div>
        <p className="section-note">What this agent should always do. Untick what you don't need.</p>
        <PickList audit={audit} sessions={p.sessions} added={p.added} picks={picks} onOpen={p.onOpen} />
      </section>
      {others}
      <AgentFacts audit={audit} />
      <footer>
        <span>
          {p.changed && "The code changed since this was read. "}
          Read on {audit.repo && "open-mic.dev on "}
          {new Date(audit.read_at).toLocaleDateString("en-US", { month: "long", day: "numeric" })}
          <button className="link" onClick={p.onRead}>
            <Reload size={13} /> Read it again
          </button>
          {p.onShutdown && (
            <button className="link" onClick={p.onShutdown} title="Delete this agent's computers on Runta and the keys Open Mic stored">
              Shut down…
            </button>
          )}
        </span>
        <PoweredByRunta />
      </footer>
      <PickBar picks={picks} onTest={p.onTest} />
    </div>
  );
}

/** In place of the audit until there is one: the files as they are opened, or the way to begin. */
function NotYet({ name, reading, files, others, onRead }: { name: string; reading: boolean; files: string[]; others: ReactNode; onRead(): void }) {
  return (
    <div className="first-read">
      <AgentFace size={104} name={name} awake={reading} />
      <h1>{reading ? "Reading your agent…" : "This agent hasn't been read yet"}</h1>
      {reading ? (
        <ol>
          {files.slice(-4).map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ol>
      ) : (
        <button className="btn primary" onClick={onRead}>
          Read it now
        </button>
      )}
      {others}
    </div>
  );
}

/** The clock the conversation writes its newest message by: it only runs while there is one to write. */
function useWriting(count: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - started > 2500) clearInterval(timer);
    }, 60);
    return () => clearInterval(timer);
  }, [count]);
  return now;
}

export function AuditPage(p: AuditPageProps) {
  const { audit } = p;
  const now = useWriting(p.events.length);
  const [split] = useState(() => Math.min(42, Number(localStorage.getItem("open-mic.split")) || 38));
  const tied = new Set(audit?.findings.flatMap((f) => f.sessions));
  const others = p.sessions.filter((s) => s.kind !== "new" && !tied.has(s.playground ?? ""));
  const [leaving, setLeaving] = useState(false);
  const reading = Boolean(p.reading);
  const otherSessions = others.length > 0 && (
    <section>
      <h2>{audit ? "Other sessions" : "Sessions"}</h2>
      <ul className="findings others">
        {others.map((s) => (
          <li key={s.playground}>
            <div>
              <h3>{s.playground}</h3>
            </div>
            <SessionLink session={s} onOpen={p.onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <div className="window">
      <TopBar>
        {leaving && reading ? (
          <span className="leave-ask">
            Leaving stops the reading.
            <button className="btn small" onClick={p.onBack}>
              Leave
            </button>
            <button className="btn small ghost" onClick={() => setLeaving(false)}>
              Stay
            </button>
          </span>
        ) : (
          <>
            <button className="crumb" onClick={() => (reading ? setLeaving(true) : p.onBack())}>
              <Back size={14} />
              Your agents
            </button>
            <span className="crumb-sep">/</span>
            <span className="crumb here">{audit?.agent.name ?? p.name}</span>
          </>
        )}
      </TopBar>
      {p.problem && <div className="trouble">{p.problem}</div>}
      <div className="studio" style={{ "--split": `${split}%` } as React.CSSProperties}>
        <Conversation
          events={p.events}
          now={now}
          driver={p.driver}
          where="laptop"
          waiting={false}
          terminal={p.terminal}
          terminalNeeded={p.terminalNeeded}
          placeholder="Ask about anything else in your agent…"
          empty={
            reading ? undefined : p.pickingUp ? (
              <div className="stream-empty" role="status">
                <AgentLogo driver={p.driver} size={22} />
                <b>
                  Picking up your audit{" "}
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </b>
                <span>{p.driver === "codex" ? "Codex" : "Claude Code"} is reading what the website found. It will say where to start.</span>
              </div>
            ) : (
              <div className="ask-audit">
                <h2>{audit ? "Ask about anything else" : "Ask about your agent"}</h2>
                <p>It reads the code to answer. If it finds something worth testing, it joins your list.</p>
                {p.suggestions.map((q) => (
                  <button key={q} onClick={() => p.onAsk(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )
          }
          onSend={p.onAsk}
          onPick={p.onPick}
        />
        <div className="divider fixed" />
        <section className="stage">
          <div className="stage-body">
            {!audit && !reading && p.report ? (
              <div className="audit old-report">
                <section className="old-note">
                  <p>
                    <b>This report is from an older version.</b> Read the agent again to get a list of what to test.
                  </p>
                  <button className="btn primary" onClick={p.onRead}>
                    Read it again
                  </button>
                </section>
                {otherSessions}
                <Reader text={p.report} />
              </div>
            ) : !audit || reading ? (
              <NotYet name={p.name} reading={reading} files={p.reading ?? []} others={otherSessions} onRead={p.onRead} />
            ) : (
              <Audited key={p.name} {...p} audit={audit} others={otherSessions} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
