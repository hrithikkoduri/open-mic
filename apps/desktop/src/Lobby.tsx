// The lobby: the repo and its sessions, one card each, as `open-mic` lists them. A card says where the session runs
// and how far it got; one that can't be opened says why, on the card.
import { useState } from "react";
import { Check, Chevron, ClaudeMark, Cloud, Folder, Laptop, Moon, Plus } from "./icons.tsx";
import type { Driver, Session } from "./sessions.ts";
import { TopBar } from "./TopBar.tsx";

const WHERE: Record<Session["kind"], { label: string; tone: string }> = {
  runta: { label: "Running on Runta", tone: "run" },
  wake: { label: "Shut down", tone: "wait" },
  laptop: { label: "On this Mac", tone: "idle" },
  finished: { label: "Finished", tone: "done" },
  new: { label: "", tone: "idle" },
};

function WhereIcon({ kind }: { kind: Session["kind"] }) {
  if (kind === "runta") return <Cloud />;
  if (kind === "wake") return <Moon />;
  if (kind === "finished") return <Check />;
  return <Laptop />;
}

/** One bar a round: how many core tests passed. */
function Rounds({ rounds }: { rounds: number[] }) {
  if (!rounds.length) return <span className="card-norounds">No rounds yet</span>;
  return (
    <span className="card-rounds" title={rounds.map((r, i) => `Round ${i + 1}: ${Math.round(r * 100)}%`).join(" · ")}>
      {rounds.map((r, i) => (
        <span key={i} className="card-round">
          <i style={{ height: `${Math.max(8, r * 100)}%` }} className={r >= 0.9 ? "good" : ""} />
        </span>
      ))}
      <b>{Math.round(rounds[rounds.length - 1] * 100)}%</b>
    </span>
  );
}

function Card({ s, i, onOpen }: { s: Session; i: number; onOpen(s: Session): void }) {
  const [refused, setRefused] = useState(false);
  const where = WHERE[s.kind];
  const p = s.progress;
  return (
    <li className={`card tone-${where.tone}${refused ? " refused" : ""}`} style={{ "--i": i } as React.CSSProperties}>
      <button className="card-main" onClick={() => (s.problem ? setRefused(true) : onOpen(s))}>
        <span className="card-icon">
          <WhereIcon kind={s.kind} />
        </span>
        <span className="card-text">
          <span className="card-name">
            {s.playground}
            <span className="chip">{where.label}</span>
          </span>
          <span className="card-status">
            {p?.status}
            {p && <span className="sep">·</span>}
            {p?.ago}
          </span>
        </span>
        {p && <Rounds rounds={p.rounds} />}
        {p && (
          <span className="card-budget">
            <b>${p.spent_usd.toFixed(2)}</b> of ${p.limit_usd.toFixed(0)}
          </span>
        )}
        <span className="card-go">
          <Chevron />
        </span>
      </button>
      {refused && s.problem && (
        <div className="card-problem" role="alert">
          <span>{s.problem}</span>
          <button className="btn small" onClick={() => setRefused(false)}>
            OK
          </button>
        </div>
      )}
    </li>
  );
}

export function Lobby({ repo, sessions, driver, onDriver, onOpen }: { repo: string; sessions: Session[]; driver: Driver; onDriver(d: Driver): void; onOpen(s: Session): void }) {
  const name = repo.split("/").pop();
  const fresh = sessions.find((s) => s.kind === "new");
  const rest = sessions.filter((s) => s.kind !== "new");
  return (
    <div className="window">
      <TopBar />
      <main className="lobby">
        <div className="lobby-col">
          <header className="lobby-head">
            <div>
              <div className="eyebrow">Your agent's repo</div>
              <h1>{name}</h1>
              <div className="lobby-path">{repo}</div>
            </div>
            <button className="btn">
              <Folder /> Change repo
            </button>
          </header>

          <section className="lobby-new" style={{ "--i": 0 } as React.CSSProperties}>
            <div className="lobby-new-text">
              <h2>Start something new</h2>
              <p>A free audit of your agent first, on this Mac. Then pick what to test, and simulated users go to work on it.</p>
            </div>
            <div className="lobby-new-actions">
              <div className="segmented" role="radiogroup" aria-label="Work with">
                <button role="radio" aria-checked={driver === "claude"} onClick={() => onDriver("claude")}>
                  <ClaudeMark size={13} /> Claude Code
                </button>
                <button role="radio" aria-checked={driver === "codex"} onClick={() => onDriver("codex")}>
                  Codex
                </button>
              </div>
              <button className="btn primary" onClick={() => fresh && onOpen({ ...fresh, opensAt: 0 })}>
                <Plus /> New session
              </button>
            </div>
          </section>

          <div className="eyebrow sessions-label">Sessions</div>
          <ul className="cards">
            {rest.map((s, i) => (
              <Card key={s.index} s={s} i={i + 1} onOpen={onOpen} />
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
