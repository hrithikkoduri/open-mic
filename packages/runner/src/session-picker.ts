// `open-mic` in a repo: which of the repo's sessions to open, one per playground plus a new one. Each row says where that
// playground is: on Runta with Claude Code there, shut down on Runta (it starts again when picked), or on this laptop.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import search from "@inquirer/search";
import { type Finished, PlaygroundState, reportTextPath, stateDir } from "@open-mic/core";
import type { PlaygroundEntry } from "@open-mic/runta";
import { ago, numbers, statusWords } from "./playground-picker.ts";
import { bold, dim, green } from "./style.ts";

export type SessionChoice =
  /** Claude Code runs on the playground computer: connect to it. */
  | { kind: "runta"; playground: string; entry: PlaygroundEntry }
  /** Runta shut its computers down: start them again, then connect. */
  | { kind: "wake"; playground: string; entry: PlaygroundEntry }
  /** Its work is on this laptop: Claude Code here, on that playground. */
  | { kind: "laptop"; playground: string; note: string }
  /** Set aside with open-mic finish: its report is on this laptop. */
  | { kind: "finished"; playground: string; finished: Finished }
  | { kind: "new" };

/** A laptop playground in a few words, from its state file if it has one. */
export function laptopNote(repo: string, name: string): string {
  const file = join(stateDir({ repo, name }), "state.json");
  if (!existsSync(file)) return "plan ready, no rounds yet";
  try {
    const rounds = PlaygroundState.parse(JSON.parse(readFileSync(file, "utf8"))).rounds.length;
    return rounds ? `${rounds} round${rounds === 1 ? "" : "s"} so far` : "plan ready, no rounds yet";
  } catch {
    return "plan ready";
  }
}

/**
 * The repo's sessions: its playgrounds on Runta (from their computers) and on the laptop (from .open-mic/), one row each,
 * then "Start something new". On Runta first, most recently active first; a playground whose computers are set up but
 * whose Claude Code is still on the laptop counts as on the laptop.
 */
export function sessionChoices(local: string[], entries: PlaygroundEntry[], note: (name: string) => string, finished: Array<{ name: string; finished: Finished }> = []): SessionChoice[] {
  const onRunta = [...entries].sort((a, b) => (b.last_activity_ms ?? 0) - (a.last_activity_ms ?? 0) || a.playground.localeCompare(b.playground));
  const remote: SessionChoice[] = onRunta.flatMap((entry): SessionChoice[] => {
    if (entry.computer_state === "shutdown") return [{ kind: "wake", playground: entry.playground, entry }];
    return entry.claude_started === false ? [] : [{ kind: "runta", playground: entry.playground, entry }];
  });
  const shown = new Set(onRunta.filter((e) => e.computer_state === "shutdown" || e.claude_started !== false).map((e) => e.playground));
  const laptop: SessionChoice[] = [...new Set([...local, ...entries.map((e) => e.playground)])]
    .sort()
    .filter((name) => !shown.has(name))
    .map((name) => ({ kind: "laptop", playground: name, note: note(name) }));
  const done: SessionChoice[] = finished.filter((f) => !shown.has(f.name)).map((f) => ({ kind: "finished", playground: f.name, finished: f.finished }));
  const finishedNames = new Set(finished.map((f) => f.name));
  return [...remote, ...laptop.filter((c) => c.kind === "new" || !finishedNames.has(c.playground)), { kind: "new" }, ...done];
}

/** A finished playground in a few words: rounds, last core pass rate, the branch its fixes came home on. */
export function finishedWords(f: Finished): string {
  const parts = [`${f.rounds} round${f.rounds === 1 ? "" : "s"}`];
  if (f.core_pass_rate !== undefined) parts.push(`core ${Math.round(f.core_pass_rate * 100)}%`);
  if (f.branch) parts.push(`fixes on ${f.branch}`);
  return parts.join(", ");
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - visible(s)));

/** One aligned line per choice: name, where it is, then what it is doing. */
export function sessionLines(choices: SessionChoice[], now = Date.now()): string[] {
  const named = choices.filter((c) => c.kind !== "new");
  const width = Math.max(0, ...named.map((c) => c.playground.length));
  return choices.map((c) => {
    if (c.kind === "new") return green("+ Start something new");
    const name = pad(bold(c.playground), width);
    if (c.kind === "laptop") return `${name}  on your laptop · ${dim(c.note)}`;
    if (c.kind === "finished") return `${name}  ${dim(`finished · ${finishedWords(c.finished)}${c.finished.report === false ? "" : ` · report in ${reportTextPath(c.playground)}`}`)}`;
    if (c.kind === "wake")
      return c.entry.stopped_why
        ? `${name}  ${dim(`on Runta, shut down · ${c.entry.stopped_why}`)}`
        : `${name}  ${dim("on Runta, shut down · picking it starts it again (about a minute, uses Runta credit)")}`;
    if (c.entry.computer_state === "suspended" || c.entry.computer_state === "paused") return `${name}  on Runta, asleep · ${dim("nothing ran for a while; picking it wakes it in a few seconds")}`;
    return [`${name}  on Runta · ${statusWords(c.entry)}`, numbers(c.entry), dim(ago(c.entry.last_activity_ms, now))].filter(Boolean).join(" · ");
  });
}

/** Arrow keys to move, type to search by playground name, Enter to open. */
export async function pickSession(choices: SessionChoice[]): Promise<SessionChoice> {
  const lines = sessionLines(choices);
  return search<SessionChoice>({
    message: "Open which session? · type to search, Enter to open",
    pageSize: 12,
    source: (term) => {
      const t = (term ?? "").toLowerCase();
      return choices
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => !t || c.kind === "new" || c.playground.includes(t))
        .map(({ c, i }) => ({ value: c, name: lines[i], short: c.kind === "new" ? "Start something new" : c.playground }));
    },
    theme: { style: { searchTerm: (s: string) => green(s) } },
  });
}
