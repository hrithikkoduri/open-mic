// The app's home, one page: the audits, the sessions still going, and New. An audit is of one agent and holds what was
// found; a session tests one of those findings. Where an audit was made (here or on open-mic.dev) makes no difference.
import { useState } from "react";
import type { AuditRecord } from "@open-mic/audit";
import { standing } from "./Findings.tsx";
import { Chevron, Plus } from "./icons.tsx";
import { PoweredByRunta } from "./logos.tsx";
import type { Driver, Session } from "./sessions.ts";
import { Start, StartSheet } from "./Start.tsx";
import { TopBar } from "./TopBar.tsx";

/** One agent the app knows: its code on this Mac, its audit once it is read, and its sessions. */
export interface Agent {
  folder: string;
  audit: AuditRecord;
  sessions: Session[];
}

const tested = (a: Agent) => a.audit.findings.filter((f) => f.sessions.some((name) => a.sessions.some((s) => s.playground === name && s.kind === "finished"))).length;

function AuditRow({ agent, onOpen }: { agent: Agent; onOpen(): void }) {
  const total = agent.audit.findings.length;
  const done = tested(agent);
  return (
    <li>
      <button onClick={onOpen}>
        <span>
          <b>{agent.audit.agent.name}</b>
          <em>{agent.audit.repo?.slug ?? agent.folder}</em>
        </span>
        <span className="state">{done ? `${done} of ${total} tested` : `${total} to test`}</span>
        <Chevron size={14} />
      </button>
    </li>
  );
}

function SessionRow({ agent, session, onOpen }: { agent: Agent; session: Session; onOpen(): void }) {
  const [why, setWhy] = useState(false);
  const { words, tone } = standing(session);
  const finding = agent.audit.findings.find((f) => f.sessions.includes(session.playground ?? ""));
  return (
    <li>
      <button onClick={() => (session.problem ? setWhy((w) => !w) : onOpen())}>
        <span>
          <b>{finding?.rule.replace(/\.$/, "") ?? session.playground}</b>
          <em>{agent.audit.agent.name}</em>
        </span>
        <span className={`state ${tone}`}>
          <i />
          {words}
        </span>
        <Chevron size={14} />
      </button>
      {why && <p role="alert">{session.problem}</p>}
    </li>
  );
}

export interface HomeProps {
  agents: Agent[];
  driver: Driver;
  /** What the link box starts with. */
  link?: string;
  onDriver(d: Driver): void;
  onAudit(a: Agent): void;
  onSession(a: Agent, s: Session): void;
  /** Reads the agent at a GitHub link; says why it can't. */
  onLink(link: string): string | undefined;
  onFolder(): void;
}

export function Home(p: HomeProps) {
  const [starting, setStarting] = useState(false);
  const start = { driver: p.driver, link: p.link, onDriver: p.onDriver, onLink: p.onLink, onFolder: p.onFolder };
  const going = p.agents.flatMap((agent) => agent.sessions.filter((s) => s.kind !== "new" && s.kind !== "finished").map((session) => ({ agent, session })));
  return (
    <div className="window">
      <TopBar />
      <main className="home">
        {!p.agents.length ? (
          <div className="home-start">
            <Start {...start} />
          </div>
        ) : (
          <div className="home-col">
            <header>
              <h1>Your agents</h1>
              <button className="btn primary" onClick={() => setStarting(true)}>
                <Plus /> New
              </button>
            </header>
            <div className="home-lists">
              <section>
                <h2>Audits</h2>
                <ul>
                  {p.agents.map((a) => (
                    <AuditRow key={a.folder} agent={a} onOpen={() => p.onAudit(a)} />
                  ))}
                </ul>
              </section>
              <section>
                <h2>Ongoing sessions</h2>
                {going.length ? (
                  <ul>
                    {going.map(({ agent, session }) => (
                      <SessionRow key={`${agent.folder}:${session.playground}`} agent={agent} session={session} onOpen={() => p.onSession(agent, session)} />
                    ))}
                  </ul>
                ) : (
                  <p className="none">Nothing is running. Open an audit to test something.</p>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
      <footer className="lobby-foot">
        <PoweredByRunta />
      </footer>
      {starting && <StartSheet {...start} onClose={() => setStarting(false)} />}
    </div>
  );
}
