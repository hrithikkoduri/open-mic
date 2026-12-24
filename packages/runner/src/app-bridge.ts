// What the desktop app (apps/desktop, Tauri) asks the CLI, as JSON on stdout, so the app keeps no logic of its own:
//   open-mic sessions --json [--repo <dir>]                     the repo's sessions, as the picker lists them
//   open-mic open --json --audit                                reads the agent, or answers a question about it (stdin)
//   open-mic open --json --picks                                one new test of what was picked from the audit (stdin: Picked)
//   open-mic open --json --pick-up                              carries on from the audit open-mic.dev made
//   open-mic open --json --there <playground>                   moves to its computer on Runta, once that is set up
//   open-mic open --json --repo <dir> --index <n> [--codex]     opens one: the agent's command, where it runs, the watch link
// Lines for the user (a wake's progress, a Runta note) come back in "notes".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Picked, pickedFindings, PlaygroundState, stateDir } from "@open-mic/core";
import { stdin } from "./app-studio.ts";
import { readPlan, remoteProgressLink, type Account, type Driver } from "@open-mic/runta";
import { ago, statusWords } from "./playground-picker.ts";
import type { SessionChoice } from "./session-picker.ts";
import { auditOpening, openingFor, openingThere, pickDriver, picksOpening, pickUpOpening, repoSessions } from "./window.ts";

const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

export interface AppSession {
  index: number;
  kind: SessionChoice["kind"];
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
    /** What the coding agent waits for the user to do. */
    asks?: string;
    /** The simulated users in the plan. */
    people?: Array<{ id: string; name: string; behaviour?: string }>;
  };
}

/** One number a test round: how many of its core tests passed. */
const rates = (state: PlaygroundState | undefined) => (state?.rounds ?? []).filter((r) => !r.token_saving && r.core_pass_rate !== undefined).map((r) => r.core_pass_rate!);

const testsOf = (state: PlaygroundState | undefined) =>
  (state?.rounds ?? []).map((r) => ({
    passed: r.pairs.filter((p) => p.status === "done" && p.pass).length,
    failed: r.pairs.filter((p) => p.status === "done" && !p.pass).length,
    total: r.pairs.length,
    ...(r.token_saving && { tokens: true }), // the cheaper version tried on the same tests, not a round of fixes
  }));

/** The simulated users of a session, from its plan on this computer; none before there is a plan. */
function peopleOf(repo: string, playground: string) {
  try {
    return readPlan({ repo, name: playground }).personas.map(({ id, name, behaviour }) => ({ id, name, ...(behaviour && { behaviour }) }));
  } catch {
    return [];
  }
}

function progressOf(repo: string, c: SessionChoice): AppSession["progress"] {
  if (c.kind === "new") return undefined;
  if (c.kind === "finished") {
    const f = c.finished;
    const when = f.finished_at ? new Date(f.finished_at).toLocaleDateString([], { month: "short", day: "numeric" }) : "";
    return {
      status: [`${f.rounds} round${f.rounds === 1 ? "" : "s"}`, f.branch && `fixes on ${f.branch}`].filter(Boolean).join(" · "),
      rounds: f.core_pass_rate === undefined ? [] : [f.core_pass_rate],
      spent_usd: 0,
      limit_usd: 0,
      ago: when,
    };
  }
  if (c.kind === "laptop") {
    let state: PlaygroundState | undefined;
    try {
      state = PlaygroundState.parse(JSON.parse(readFileSync(join(stateDir({ repo, name: c.playground }), "state.json"), "utf8")));
    } catch {
      state = undefined; // no rounds ran on this laptop
    }
    return {
      status: c.note.charAt(0).toUpperCase() + c.note.slice(1),
      rounds: rates(state),
      spent_usd: state?.budget.spent_usd ?? 0,
      limit_usd: state?.budget.limit_usd ?? 0,
      ago: "",
      tests: testsOf(state),
      people: peopleOf(repo, c.playground),
    };
  }
  const s = c.entry.state;
  const status =
    c.kind === "wake" ? (c.entry.stopped_why ?? "Runta shut it down. Opening it starts it again") : c.entry.computer_state !== "running" ? "Asleep. Opening it wakes it" : plain(statusWords(c.entry));
  return {
    status: status.charAt(0).toUpperCase() + status.slice(1),
    rounds: rates(s),
    spent_usd: s?.budget.spent_usd ?? 0,
    limit_usd: s?.budget.limit_usd ?? 0,
    ago: ago(c.entry.last_activity_ms),
    tests: testsOf(s),
    people: peopleOf(repo, c.playground),
    ...(c.kind === "runta" && c.entry.asks && { asks: c.entry.asks }),
    ...(c.kind === "runta" && c.entry.computer_state !== "running" && { asleep: true }),
  };
}

function args() {
  return parseArgs({
    args: process.argv.slice(3),
    options: {
      json: { type: "boolean" },
      repo: { type: "string" },
      index: { type: "string" },
      codex: { type: "boolean" },
      audit: { type: "boolean" },
      "pick-up": { type: "boolean" },
      picks: { type: "boolean" },
      there: { type: "string" },
    },
  }).values;
}

/** The repo's sessions, as the picker lists them. */
export async function appSessions(repo: string, notes: string[]): Promise<AppSession[]> {
  const { choices } = await repoSessions(repo, (l) => notes.push(l));
  return choices.map((c, index) => ({ index, kind: c.kind, ...(c.kind !== "new" && { playground: c.playground }), progress: progressOf(repo, c) }));
}

export async function sessionsJson(cwd: string) {
  const v = args();
  const repo = v.repo ?? cwd;
  const notes: string[] = [];
  const sessions = await appSessions(repo, notes);
  console.log(JSON.stringify({ repo, driver: pickDriver(v.codex ? "codex" : undefined) ?? null, sessions, notes }));
}

/** What to run: the audit (with a question on stdin, or none to read the agent), what was picked from it, or a session. */
export async function openJson(cwd: string) {
  const v = args();
  const repo = v.repo ?? cwd;
  const driver: Driver | undefined = pickDriver(v.codex ? "codex" : undefined);
  if (!driver) throw new Error(v.codex ? "Codex isn't installed" : "neither Claude Code nor Codex is installed");
  const notes: string[] = [];
  if (v["pick-up"]) return console.log(JSON.stringify({ ...pickUpOpening(driver), watch: null, notes }));
  if (v.audit) return console.log(JSON.stringify({ ...auditOpening(driver, (await stdin()) || undefined), watch: null, notes }));
  if (v.picks) {
    const picked = Picked.parse(JSON.parse(await stdin()));
    if (!picked.findings.length && !picked.cheaper) throw new Error("nothing is picked to test");
    return console.log(JSON.stringify({ ...picksOpening(driver, pickedFindings(repo, picked), picked.cheaper), watch: null, notes }));
  }
  const watchLink = (acct: Account, name: string) =>
    remoteProgressLink(acct, { repo, name }).then(
      (l) => l.url,
      () => null,
    );
  if (v.there) {
    const { acct, opening } = await openingThere(repo, v.there, driver, (l) => notes.push(l));
    return console.log(JSON.stringify({ ...opening, watch: acct ? await watchLink(acct, v.there) : null, notes }));
  }
  const { acct, choices } = await repoSessions(repo, (l) => notes.push(l));
  const choice = choices[Number(v.index)];
  if (!choice) throw new Error(`no session ${v.index}: list them again`);
  const opening = await openingFor(repo, choice, driver, acct, (l) => notes.push(l));
  const watch = opening.where === "the playground computer" && acct && choice.kind !== "new" ? await watchLink(acct, choice.playground) : null;
  console.log(JSON.stringify({ ...opening, watch, notes }));
}
