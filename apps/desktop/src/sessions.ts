// What the CLI's JSON commands return (packages/runner/src/app-bridge.ts), and how a row reads.

export type Driver = "claude" | "codex";

export interface Session {
  index: number;
  kind: "runta" | "wake" | "laptop" | "finished" | "new";
  playground?: string;
  /** The picker's row: the name, then where it is and how far it got. */
  line: string;
  /** How far it got, for the lobby's card. */
  progress?: { status: string; rounds: number[]; spent_usd: number; limit_usd: number; ago: string };
  /** Why it can't be opened right now, in Runta's words made plain. */
  problem?: string;
  /** Sample sessions only: where in the recorded run this one opens (0 to 1). */
  opensAt?: number;
  /** Sample sessions only: it opens paused at that moment (one that waits for you). */
  holds?: boolean;
}

export interface SessionList {
  repo: string;
  /** The agent a new session opens with; null when neither is installed. */
  driver: Driver | null;
  sessions: Session[];
  notes: string[];
}

export interface Opened {
  /** The agent's command, for its terminal. */
  left: string;
  where: "your laptop" | "the playground computer";
  title?: string;
  driver?: Driver;
  /** The Run view's command, shown when there is no watch page. */
  panel: string;
  watch: string | null;
  notes: string[];
}

/** A row's second line: the picker's line without the name in front. */
export function detailOf(s: Session): string {
  if (s.kind === "new") return "A new playground, from the audit";
  const rest = s.playground && s.line.startsWith(s.playground) ? s.line.slice(s.playground.length) : s.line;
  return rest.trim().replace(/^·\s*/, "");
}
