// A session's state in a word, and the link that opens it.
import { Chevron } from "./icons.tsx";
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
