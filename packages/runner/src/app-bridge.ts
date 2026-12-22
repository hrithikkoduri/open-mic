// What the desktop app (apps/desktop, Tauri) asks the CLI, as JSON on stdout, so the app keeps no logic of its own:
//   open-mic sessions --json [--repo <dir>]                     the repo's sessions, as the picker lists them
//   open-mic open --json --repo <dir> --index <n> [--codex]     opens one: the agent's command, where it runs, the watch link
// Lines for the user (a wake's progress, a Runta note) come back in "notes".
import { parseArgs } from "node:util";
import { remoteProgressLink, type Driver } from "@open-mic/runta";
import { sessionLines, type SessionChoice } from "./session-picker.ts";
import { openingFor, pickDriver, repoSessions } from "./window.ts";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

export interface AppSession {
  index: number;
  kind: SessionChoice["kind"];
  playground?: string;
  /** The picker's row, without colour. */
  line: string;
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
  const sessions: AppSession[] = choices.map((c, index) => ({ index, kind: c.kind, ...(c.kind !== "new" && { playground: c.playground }), line: lines[index] }));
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
