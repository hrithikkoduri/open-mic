// The lobby: the repo and its sessions, one card each, as `open-mic` lists them. A card says where the session runs
// and how far it got; one that can't be opened says why, on the card.
import { useState } from "react";
import { mark } from "./brand.ts";
import { Check, Chevron, Cloud, Folder, Laptop, Moon, Plus, Reload } from "./icons.tsx";
import { AgentLogo, PoweredByRunta } from "./logos.tsx";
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
function Rounds({ rounds, kind }: { rounds: number[]; kind: Session["kind"] }) {
  if (!rounds.length) return kind === "finished" ? <span /> : <span className="card-norounds">No rounds yet</span>;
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

function Card({ s, i, problem, onOpen }: { s: Session; i: number; problem?: string; onOpen(s: Session): void }) {
  // A sample session that can't be opened says why when it is tried; a real one after Runta refused it.
  const [tried, setTried] = useState(false);
  const why = problem ?? (tried ? s.problem : undefined);
  const where = WHERE[s.kind];
  const p = s.progress;
  return (
    <li className={`card tone-${where.tone}${why ? " refused" : ""}`} style={{ "--i": i } as React.CSSProperties}>
      <button className="card-main" onClick={() => (s.problem ? setTried(true) : onOpen(s))}>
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
            {p?.status && p.ago && <span className="sep">·</span>}
            {p?.ago}
          </span>
        </span>
        {p ? <Rounds rounds={p.rounds} kind={s.kind} /> : <span />}
        {p && p.limit_usd > 0 ? (
          <span className="card-budget">
            <b>${p.spent_usd.toFixed(2)}</b> of ${p.limit_usd.toFixed(0)}
          </span>
        ) : (
          <span />
        )}
        <span className="card-go">
          <Chevron />
        </span>
      </button>
      {why && (
        <div className="card-problem" role="alert">
          <span>{why}</span>
          {!s.problem && (
            <button className="btn small" onClick={() => onOpen(s)}>
              Try again
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function Lobby({
  repo,
  sessions,
  driver,
  note,
  problems = {},
  sample = false,
  onDriver,
  onOpen,
  onPickRepo,
  onRefresh,
  onSample,
  onLeaveSample,
  onShutdown,
}: {
  repo: string;
  /** Undefined while they are being looked up. */
  sessions?: Session[];
  driver: Driver;
  note?: string;
  /** Why a session couldn't be opened, by playground. */
  problems?: Record<string, string>;
  /** The sample run's lobby: nothing here is live. */
  sample?: boolean;
  onDriver(d: Driver): void;
  onOpen(s: Session): void;
  onPickRepo?(): void;
  onRefresh?(): void;
  onSample?(): void;
  onLeaveSample?(): void;
  onShutdown?(): void;
}) {
  const name = repo.split("/").pop();
  const fresh = sessions?.find((s) => s.kind === "new");
  const rest = sessions?.filter((s) => s.kind !== "new") ?? [];
  if (!repo)
    return (
      <div className="window">
        <TopBar />
        <main className="lobby">
          <div className="lobby-empty">
            <span className="lobby-mark" dangerouslySetInnerHTML={{ __html: mark(9) }} />
            <h1>Pick your agent's repo</h1>
            <p>Open Mic tests your AI agent against simulated users, fixes what fails, and opens a pull request. It starts with a free audit, on this Mac.</p>
            <div className="lobby-empty-actions">
              <button className="btn primary" onClick={onPickRepo}>
                <Folder /> Choose repo
              </button>
              {onSample && (
                <button className="btn" onClick={onSample}>
                  See a sample run
                </button>
              )}
            </div>
          </div>
        </main>
        <footer className="lobby-foot">
          <PoweredByRunta />
        </footer>
      </div>
    );
  return (
    <div className="window">
      <TopBar
        right={
          sample ? (
            <>
              <span className="sample-tag">Sample run · nothing here is live</span>
              {onLeaveSample && (
                <button className="btn" onClick={onLeaveSample}>
                  Back to your repo
                </button>
              )}
            </>
          ) : undefined
        }
      />
      <main className="lobby">
        <div className="lobby-col">
          <header className="lobby-head">
            <div>
              <div className="eyebrow">Your agent's repo</div>
              <h1>{name}</h1>
              <div className="lobby-path">{repo}</div>
            </div>
            {!sample && (
              <button className="btn" onClick={onPickRepo}>
                <Folder /> Change repo
              </button>
            )}
          </header>

          <section className="lobby-new" style={{ "--i": 0 } as React.CSSProperties}>
            <div className="lobby-new-text">
              <h2>Start something new</h2>
              <p>A free audit of your agent first, on this Mac. Then pick what to test, and simulated users go to work on it.</p>
            </div>
            <div className="lobby-new-actions">
              <div className="segmented" role="radiogroup" aria-label="Work with">
                <button role="radio" aria-checked={driver === "claude"} onClick={() => onDriver("claude")}>
                  <AgentLogo driver="claude" size={13} /> Claude Code
                </button>
                <button role="radio" aria-checked={driver === "codex"} onClick={() => onDriver("codex")}>
                  <AgentLogo driver="codex" size={13} /> Codex
                </button>
              </div>
              <button className="btn primary" disabled={!fresh} onClick={() => fresh && onOpen({ ...fresh, opensAt: 0 })}>
                <Plus /> New session
              </button>
            </div>
          </section>

          <div className="eyebrow sessions-label">
            <span>Sessions</span>
            {onRefresh && (
              <button className="refresh" onClick={onRefresh} title="Look again">
                <Reload />
              </button>
            )}
          </div>
          {note && <p className="lobby-note">{note}</p>}
          {!sessions ? (
            <div className="lobby-looking">
              <i className="spin" /> Looking for this repo's sessions, here and on Runta…
            </div>
          ) : rest.length ? (
            <ul className="cards">
              {rest.map((s, i) => (
                <Card key={`${s.kind}:${s.playground}`} s={s} i={i + 1} problem={s.playground ? problems[s.playground] : undefined} onOpen={onOpen} />
              ))}
            </ul>
          ) : (
            <div className="lobby-none">No sessions yet. Start one above.</div>
          )}
        </div>
      </main>
      <footer className="lobby-foot">
        <span className="lobby-foot-links">
          {onSample && !sample && (
            <button className="link" onClick={onSample}>
              See a sample run
            </button>
          )}
          {onShutdown && (
            <button className="link" onClick={onShutdown} title="Delete this repo's computers on Runta and the keys Open Mic stored">
              Shut down Open Mic for this repo…
            </button>
          )}
        </span>
        <PoweredByRunta />
      </footer>
    </div>
  );
}
