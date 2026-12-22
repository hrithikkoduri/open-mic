// What the desktop app (apps/desktop, Tauri) asks the CLI, as JSON on stdout, so the app keeps no logic of its own:
//   open-mic sessions --json [--repo <dir>]                     the repo's sessions, as the picker lists them
//   open-mic open --json --repo <dir> --index <n> [--codex]     opens one: the agent's command, where it runs, the watch link
// Lines for the user (a wake's progress, a Runta note) come back in "notes".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PlaygroundState, stateDir } from "@open-mic/core";
import { remoteProgressLink, type Driver } from "@open-mic/runta";
import { ago, statusWords } from "./playground-picker.ts";
import { sessionLines, type SessionChoice } from "./session-picker.ts";
import { openingFor, pickDriver, repoSessions } from "./window.ts";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

export interface AppSession {
  index: number;
  kind: SessionChoice["kind"];
  playground?: string;
  /** The picker's row, without colour. */
  line: string;
  /** How far it got, for the lobby's card. */
  progress?: { status: string; rounds: number[]; spent_usd: number; limit_usd: number; ago: string };
}

/** One number a test round: how many of its core tests passed. */
const rates = (state: PlaygroundState | undefined) => (state?.rounds ?? []).filter((r) => !r.token_saving && r.core_pass_rate !== undefined).map((r) => r.core_pass_rate!);

function progressOf(repo: string, c: SessionChoice): AppSession["progress"] {
  if (c.kind === "new") return undefined;
  if (c.kind === "finished") {
    const f = c.finished;
    const when = f.finished_at ? new Date(f.finished_at).toLocaleDateString([], { month: "short", day: "numeric" }) : "";
    return { status: [`${f.rounds} round${f.rounds === 1 ? "" : "s"}`, f.branch && `fixes on ${f.branch}`].filter(Boolean).join(" · "), rounds: f.core_pass_rate === undefined ? [] : [f.core_pass_rate], spent_usd: 0, limit_usd: 0, ago: when };
  }
  if (c.kind === "laptop") {
    let state: PlaygroundState | undefined;
    try {
      state = PlaygroundState.parse(JSON.parse(readFileSync(join(stateDir({ repo, name: c.playground }), "state.json"), "utf8")));
    } catch {
      state = undefined; // no rounds ran on this laptop
    }
    return { status: c.note.charAt(0).toUpperCase() + c.note.slice(1), rounds: rates(state), spent_usd: state?.budget.spent_usd ?? 0, limit_usd: state?.budget.limit_usd ?? 0, ago: "" };
  }
  const s = c.entry.state;
  const status = c.kind === "wake" ? (c.entry.stopped_why ?? "Runta shut it down. Opening it starts it again") : c.entry.computer_state !== "running" ? "Asleep. Opening it wakes it" : plain(statusWords(c.entry));
  return { status: status.charAt(0).toUpperCase() + status.slice(1), rounds: rates(s), spent_usd: s?.budget.spent_usd ?? 0, limit_usd: s?.budget.limit_usd ?? 0, ago: ago(c.entry.last_activity_ms) };
}

function args() {
  return parseArgs({ args: process.argv.slice(3), options: { json: { type: "boolean" }, repo: { type: "string" }, index: { type: "string" }, codex: { type: "boolean" } } }).values;
}

export async function sessionsJson(cwd: string) {
  const v = args();
  const repo = v.repo ?? cwd;
  const notes: string[] = [];
  const { choices } = await repoSessions(repo, (l) => notes.push(l));
  const lines = sessionLines(choices).map(plain);
  const sessions: AppSession[] = choices.map((c, index) => ({ index, kind: c.kind, ...(c.kind !== "new" && { playground: c.playground }), line: lines[index], progress: progressOf(repo, c) }));
  console.log(JSON.stringify({ repo, driver: pickDriver(v.codex ? "codex" : undefined) ?? null, sessions, notes }));
}

export async function openJson(cwd: string) {
  const v = args();
  const repo = v.repo ?? cwd;
  const driver: Driver | undefined = pickDriver(v.codex ? "codex" : undefined);
  if (!driver) throw new Error(v.codex ? "Codex isn't installed" : "neither Claude Code nor Codex is installed");
  const notes: string[] = [];
  const { acct, choices } = await repoSessions(repo, (l) => notes.push(l));
  const choice = choices[Number(v.index)];
  if (!choice) throw new Error(`no session ${v.index}: list them again`);
  const opening = await openingFor(repo, choice, driver, acct, (l) => notes.push(l));
  let watch: string | undefined;
  if (opening.where === "the playground computer" && acct && choice.kind !== "new")
    watch = await remoteProgressLink(acct, { repo, name: choice.playground })
      .then((l) => l.url)
      .catch(() => undefined);
  console.log(JSON.stringify({ ...opening, panel: `${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} panel --repo ${JSON.stringify(repo)}`, watch: watch ?? null, notes }));
}
