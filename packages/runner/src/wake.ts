// When a round ends, Claude Code has to hear of it. Usually it is waiting in round_status and does. But it may have
// ended its turn ("I'll pick up when the round finishes") or be waiting some other way, and on the playground computer
// nobody is there to type: the run then sits still for good (seen on the first end-user run, 2026-12-09: Claude Code
// waited in a shell loop for 14 result files, and two tests that could not run never wrote one). So the runner, when
// nobody is waiting, types one line into Claude Code itself.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import type { PlaygroundRef, PlaygroundState } from "@open-mic/core";
import { PINNED_FILE, TMUX_SESSION } from "@open-mic/runta";
import { waitedRecently } from "./state.ts";

type Round = PlaygroundState["rounds"][number];

/** What the runner types: the round's result in a line, and what to do next. */
export function wakeLine(r: Round): string {
  const passed = r.pairs.filter((p) => p.status === "done" && p.pass).length;
  const failed = r.pairs.filter((p) => p.status === "done" && !p.pass).length;
  const broke = r.pairs.filter((p) => p.status === "error").length;
  const counts = [`${passed} passed`, `${failed} did not`, ...(broke ? [`${broke} could not run`] : [])].join(", ");
  const what = r.token_saving ? (r.runta_saving ? "The token-saving check" : "The token round") : `Round ${r.n}`;
  const next = "Call round_status and carry on from what it says.";
  return r.status === "done" ? `${what} has finished: ${counts}. ${next}` : `${what} stopped before it finished (${r.status}). ${next}`;
}

export interface WakeOptions {
  onPlaygroundComputer?: boolean;
  /** Claude Code was waiting in round_status a moment ago: it will see the round end by itself. */
  waited?: boolean;
  tmux?: (...args: string[]) => void;
}

export function wakeClaude(pg: PlaygroundRef, r: Round, options: WakeOptions = {}): boolean {
  const onPlaygroundComputer = options.onPlaygroundComputer ?? existsSync(PINNED_FILE);
  const waited = options.waited ?? waitedRecently(pg);
  const tmux = options.tmux ?? ((...args: string[]) => void execFileSync("tmux", args, { stdio: "ignore" }));
  if (!onPlaygroundComputer || waited) return false;
  try {
    tmux("send-keys", "-t", TMUX_SESSION, "-l", wakeLine(r));
    tmux("send-keys", "-t", TMUX_SESSION, "Enter");
    return true;
  } catch {
    return false; // no window to type into: the round's result is in the state file all the same
  }
}
