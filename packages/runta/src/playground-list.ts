// Every playground in the user's Runta account (open-mic list, open-mic connect): found from playground computer names
// (computerName), with each one's progress read from its state file over one exec.
import { PlaygroundState } from "@open-mic/core";
import { parseComputerName, type Account } from "./playground.ts";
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
  /** When the state file last changed (ms since 1970), as a stand-in for the last activity. */
  last_activity_ms?: number;
}

const LISTED = ["running", "suspended", "paused", "creating", "shutdown"];

/** The state file is the only one under /work/*\/.open-mic/<name>/state/ (one repo per playground computer). */
const readStateCommand = (playground: string) => `f=$(ls /work/*/.open-mic/${playground}/state/state.json 2>/dev/null | head -1); [ -n "$f" ] && stat -c %Y "$f" && cat "$f"`;

export async function listPlaygroundEntries({ runta }: Account): Promise<PlaygroundEntry[]> {
  const computers = (await runta.runtimes.list(LISTED)).flatMap((r) => {
    const parts = parseComputerName(r.name);
    return parts?.role === "playground" ? [{ r, parts }] : [];
  });
  return Promise.all(
    computers.map(async ({ r, parts }) => {
      const state = String(r.cachedInfo.status);
      const entry: PlaygroundEntry = { playground: parts.playground, repo_slug: parts.repo_slug, repo_hash: parts.repo_hash, runtime_id: r.id, computer: r.name, computer_state: state };
      if (state !== "running") return entry;
      try {
        const out = await sh(r as unknown as RuntimeLike, readStateCommand(parts.playground), 20);
        if (out.code !== 0) return entry;
        const [mtime, ...json] = out.out.split("\n");
        return { ...entry, last_activity_ms: Number(mtime) * 1000, state: PlaygroundState.parse(JSON.parse(json.join("\n"))) };
      } catch {
        return entry; // the list still shows the playground; its progress is just unknown
      }
    }),
  );
}
