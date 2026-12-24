// Every playground in the user's Runta account (open-mic list, open-mic connect): found from playground computer names
// (computerName), with each one's progress read from its state file over one exec.
import { PlaygroundState } from "@open-mic/core";
import { CLAUDE_STARTED } from "./carry-conversation.ts";
import { parseComputerName, type Account } from "./playground.ts";
import { startProblem } from "./start-errors.ts";
import { sh, type RuntimeLike } from "./shell.ts";

export interface PlaygroundEntry {
  playground: string;
  repo_slug: string;
  repo_hash: string;
  runtime_id: string;
  computer: string;
  /** The computer's Runta state (running, suspended, paused, creating, shutdown: open-mic connect starts it again). */
  computer_state: string;
  state?: PlaygroundState;
  /** Claude Code has moved to the playground computer (known only while the computer runs). */
  claude_started?: boolean;
  /** What the coding agent there waits for the user to do (show_move), when it does. */
  asks?: string;
  /** Why Runta shut it down, in the user's words, when it says (credit used up, …): shown on the picker row. */
  stopped_why?: string;
  /** When the state file last changed (ms since 1970), as a stand-in for the last activity. */
  last_activity_ms?: number;
}

const LISTED = ["running", "suspended", "paused", "creating", "shutdown"];

/**
 * First line: whether Claude Code has moved there. Second: what it waits for the user to do, as it wrote it, or nothing.
 * Then, if there is one, the state file's time and contents: it is the only one under /work/*\/.open-mic/<name>/state/ (one repo per playground computer).
 */
const readStateCommand = (playground: string) =>
  `test -e ${CLAUDE_STARTED} && echo claude || echo laptop; cat /work/*/.open-mic/move.json 2>/dev/null | tr -d '\\n'; echo; f=$(ls /work/*/.open-mic/${playground}/state/state.json 2>/dev/null | head -1); [ -n "$f" ] && stat -c %Y "$f" && cat "$f"; true`;

/**
 * of: only that repo folder's playgrounds, so no other repo's computer is asked anything. Both parts of the name must
 * match: another clone of the same repo has the same hash, and its sessions are not this folder's to list, wake or end.
 */
export async function listPlaygroundEntries({ runta, rest }: Account, of?: { hash: string; slug: string }): Promise<PlaygroundEntry[]> {
  const computers = (await runta.runtimes.list(LISTED)).flatMap((r) => {
    const parts = parseComputerName(r.name);
    return parts?.role === "playground" && (!of || (parts.repo_hash === of.hash && parts.repo_slug === of.slug)) ? [{ r, parts }] : [];
  });
  return Promise.all(
    computers.map(async ({ r, parts }) => {
      const state = String(r.cachedInfo.status);
      const entry: PlaygroundEntry = { playground: parts.playground, repo_slug: parts.repo_slug, repo_hash: parts.repo_hash, runtime_id: r.id, computer: r.name, computer_state: state };
      if (state === "shutdown") return { ...entry, stopped_why: await stoppedWhy(rest, r.id) };
      if (state !== "running") return entry;
      try {
        const out = await sh(r as unknown as RuntimeLike, readStateCommand(parts.playground), 20);
        if (out.code !== 0) return entry;
        const [where, move, mtime, ...json] = out.out.split("\n");
        const asks = moveText(move);
        const started = { ...entry, claude_started: where.trim() === "claude", ...(asks && { asks }) };
        if (!mtime?.trim()) return started;
        return { ...started, last_activity_ms: Number(mtime) * 1000, state: PlaygroundState.parse(JSON.parse(json.join("\n"))) };
      } catch {
        return entry; // the list still shows the playground; its progress is just unknown
      }
    }),
  );
}

/** The move as show_move wrote it (core activity.ts); undefined when there is none, or it is being written. */
export function moveText(line: string): string | undefined {
  try {
    return (JSON.parse(line) as { text?: string }).text;
  } catch {
    return undefined;
  }
}

/** Runta's reason for a shut-down computer (its error_code), in plain words; undefined when it gives none or can't be asked. */
async function stoppedWhy(rest: Account["rest"], id: string): Promise<string | undefined> {
  const info = await rest.api<{ data: { error_code?: string } }>("GET", `/v2/runtimes/${id}`).catch(() => undefined);
  return startProblem(info?.data.error_code);
}
