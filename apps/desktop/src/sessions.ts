// What the CLI's JSON commands return (packages/runner/src/app-bridge.ts).

export type Driver = "claude" | "codex";

export interface Session {
  index: number;
  kind: "runta" | "wake" | "laptop" | "finished" | "new";
  playground?: string;
  /** How far it got, for its row on the home. */
  progress?: {
    status: string;
    rounds: number[];
    spent_usd: number;
    limit_usd: number;
    ago: string;
    asleep?: boolean;
    /** Each test round: how many tests passed, how many didn't, and how many there were (some may not have run). */
    tests?: Array<{ passed: number; failed: number; total: number; tokens?: boolean }>;
    /** What the coding agent waits for you to do. */
    asks?: string;
    /** The simulated users in the plan. */
    people?: Array<{ id: string; name: string; behaviour?: string }>;
  };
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
  watch: string | null;
  notes: string[];
}
