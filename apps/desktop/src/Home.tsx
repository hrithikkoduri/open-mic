// The app's home, one page: the sessions still going, the agents with their audits, and New. An audit is of one agent and holds what was
// found; a session tests one of those findings. Where an audit was made (here or on open-mic.dev) makes no difference.
import { useState } from "react";
import type { AuditRecord } from "@open-mic/audit";
import { AgentCard } from "./AgentCard.tsx";
import { Key, Plus } from "./icons.tsx";
import { KeysSheet } from "./Keys.tsx";
import { PoweredByRunta } from "./RuntaBadge.tsx";
import { SessionCard } from "./SessionCard.tsx";
import type { Driver, Session } from "./sessions.ts";
import { Start, StartSheet } from "./Start.tsx";
import { TopBar } from "./TopBar.tsx";

/** One agent the app knows: its code on this Mac, its audit once it is read, and its sessions. */
export interface Agent {
  folder: string;
  name: string;
  /** owner/name on GitHub, when it came from there. */
  slug?: string;
  /** Undefined until it has been read. */
  audit?: AuditRecord;
  /** The code has moved on since the audit read it. */
  changed?: boolean;
  /** Read by an older version, which left only a report: when. */
  reported_at?: string;
  sessions: Session[];
}

export interface HomeProps {
  /** Undefined while they are being looked up. */
  agents?: Agent[];
  /** Something to know about the list, like Runta being out of reach. */
  note?: string;
  driver: Driver;
  /** What the link box starts with. */
  link?: string;
  onDriver(d: Driver): void;
  onAudit(a: Agent): void;
  onSession(a: Agent, s: Session): void;
  /** Adds the agent at a GitHub link and opens it; says why it can't. */
  onLink(link: string): Promise<string | undefined>;
  onFolder(): Promise<string | undefined>;
}

export function Home(p: HomeProps) {
  const [starting, setStarting] = useState(false);
  const [keys, setKeys] = useState(false);
  const start = { driver: p.driver, link: p.link, onDriver: p.onDriver, onLink: p.onLink, onFolder: p.onFolder };
  const going = (p.agents ?? []).flatMap((agent) => agent.sessions.filter((s) => s.kind !== "new" && s.kind !== "finished").map((session) => ({ agent, session })));
  return (
    <div className="window">
      <TopBar
        right={
          <button className="btn" onClick={() => setKeys(true)}>
            <Key /> Keys
          </button>
        }
      />
      <main className="home">
        {!p.agents ? (
          <div className="home-start">
            <i className="spin big" />
          </div>
        ) : !p.agents.length ? (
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
            {p.note && <p className="home-note">{p.note}</p>}
            {going.length > 0 && (
              <section>
                <h2>Ongoing sessions</h2>
                <div className="session-cards">
                  {going.map(({ agent, session }) => (
                    <SessionCard key={`${agent.folder}:${session.playground}`} agent={agent} session={session} onOpen={() => p.onSession(agent, session)} />
                  ))}
                </div>
              </section>
            )}
            <section>
              <h2>Audits</h2>
              <div className="agent-cards">
                {p.agents.map((a) => (
                  <AgentCard key={a.folder} agent={a} onOpen={() => p.onAudit(a)} />
                ))}
                <button className="agent-card add" onClick={() => setStarting(true)}>
                  <Plus size={20} />
                  <b>Check another agent</b>
                  <span>From a GitHub link, or a folder</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
      <footer className="home-foot">
        <PoweredByRunta />
      </footer>
      {keys && <KeysSheet onClose={() => setKeys(false)} />}
      {starting && <StartSheet {...start} onClose={() => setStarting(false)} />}
    </div>
  );
}
