// The audit's findings: what is worth testing about the agent, each with the session that tests it, or the button that
// starts one. This list is the repo's home: a session is opened from the thing it is about.
import { Arrow, Chevron } from "./icons.tsx";
import type { Finding } from "@open-mic/audit";
import type { Session } from "./sessions.ts";

const percent = (s: Session) => (s.progress?.rounds.length ? `${Math.round(s.progress.rounds.at(-1)! * 100)}%` : undefined);

/** A session's state in a word or two, its latest score, and whether it is good, waiting, or simply under way. */
export function standing(s: Session): { words: string; rate?: string; tone: "good" | "wait" | "live" | "" } {
  const rate = percent(s);
  if (s.progress?.asks) return { words: "Waiting for you", tone: "wait" };
  if (s.kind === "finished") return { words: "Finished", rate, tone: rate && s.progress!.rounds.at(-1)! >= 0.9 ? "good" : "" };
  if (s.kind === "wake") return { words: "Paused", rate, tone: "wait" };
  if (s.kind === "laptop") return { words: "Waiting for you", tone: "wait" };
  if (s.progress?.asleep) return { words: "Asleep", rate, tone: "" };
  return { words: rate || s.progress?.tests?.length ? "Testing" : "Setting up", rate, tone: "live" };
}

export function SessionLink({ session, onOpen }: { session: Session; onOpen(s: Session): void }) {
  const { words, rate, tone } = standing(session);
  return (
    <button className={`tested ${tone}`} onClick={() => onOpen(session)} title={`${session.playground}: ${session.progress?.status ?? ""}`}>
      <i />
      {words}
      {rate && ` · ${rate}`}
      <Chevron size={13} />
    </button>
  );
}

export function Findings({ findings, sessions, added, onTest, onOpen }: { findings: Finding[]; sessions: Session[]; added?: number; onTest(f: Finding): void; onOpen(s: Session): void }) {
  return (
    <ol className="findings">
      {findings.map((f) => {
        const session = f.sessions.map((name) => sessions.find((s) => s.playground === name)).findLast(Boolean);
        return (
          <li key={f.id} className={f.id === added ? "just-added" : undefined}>
            <div>
              <h3>{f.rule}</h3>
              <p>{f.risk}</p>
              {f.question && <p className="asked">You asked: {f.question}</p>}
            </div>
            {session ? (
              <SessionLink session={session} onOpen={onOpen} />
            ) : (
              <button className="btn" onClick={() => onTest(f)}>
                Test this <Arrow size={14} />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
