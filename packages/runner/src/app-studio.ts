// What the desktop app's studio asks about one session, as JSON (app-bridge.ts routes the commands here):
//   open-mic studio --json   the run as the watch page shows it, what is the user's to do (the panel's own YOUR MOVE
//                            rules, window-view.ts todos), and the forms those steps need
//   open-mic submit --json   one form's value, read from stdin so a key never shows in a process list
//   open-mic doc --json      one of the session's documents (the audit, the report)
// A session on Runta is read from its watch page (OPEN_MIC_WATCH_URL: the link with its token, passed in the
// environment); one on the laptop from the repo's own files, with the same functions the watch page's server uses.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  type AuditRecord,
  claudeEvents,
  findAuditText,
  handoffFile,
  planFile,
  playgroundBranch,
  playgroundDir,
  readActivity,
  readAudit,
  readConfirm,
  readMove,
  writeConfirm,
  type PlaygroundRef,
  type PlaygroundState,
  ScoringSchema,
  type WatchRun,
} from "@open-mic/core";
import {
  account,
  computerName,
  currentConversation,
  editPlan,
  type GithubStep,
  loadRuntaToken,
  missingKeys,
  playgroundRepoPath,
  readAgentConfig,
  readTarget,
  repoHash,
  sh,
  type RuntimeLike,
} from "@open-mic/runta";
import { githubFor, submitGithub } from "./app-github.ts";
import { keySteps, loginStep, type FormStep } from "./key-flows.ts";
import type { Todo } from "./panel.ts";
import { newestPlayground } from "./panel-facts.ts";
import { pdfName, reportPdf } from "./report-pdf.ts";
import { watchRun } from "./watch-data.ts";
import { KEY_LATER, todos, type WindowFacts } from "./window-view.ts";

const values = () =>
  parseArgs({
    args: process.argv.slice(3),
    options: {
      json: { type: "boolean" },
      repo: { type: "string" },
      playground: { type: "string" },
      since: { type: "string" },
      "moved-at": { type: "string" },
      form: { type: "string" },
      id: { type: "string" },
    },
  }).values;

/** A form the app draws: what the panel's form shows, without the functions behind it. */
/** GitHub's part, in one line (its card: GithubCards.tsx). */
const MOVES: Record<NonNullable<GithubStep["ask"]>, string> = {
  connect: "Connect GitHub to get the fixes as a pull request",
  add: "Let Runta reach this repo on GitHub",
  refresh: "Approve GitHub again, so Runta sees this repo",
  fork: "Fork this repo to your GitHub",
};

export type FormMeta = Omit<FormStep, "check" | "save">;
const meta = ({ check: _check, save: _save, ...rest }: FormStep): FormMeta => rest;

/** The watch page's address and token, when the session is on Runta. */
function watchPage(): { base: string; token: string } | undefined {
  const link = process.env.OPEN_MIC_WATCH_URL;
  if (!link) return undefined;
  const url = new URL(link);
  return { base: url.origin, token: url.searchParams.get("t") ?? "" };
}
const ask = async <T>(page: { base: string; token: string }, path: string): Promise<T> => {
  const res = await fetch(`${page.base}${path}?t=${encodeURIComponent(page.token)}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(res.status === 401 ? "the watch link's token is no longer valid" : `the playground computer answered ${res.status}`);
  return (await res.json()) as T;
};

/** The repo's files the coding agent opened, oldest first: what the audit page shows while the agent is being read. */
export function filesOpened(jsonl: string, repo: string): string[] {
  const out: string[] = [];
  for (const line of jsonl.split("\n")) {
    if (!line.includes('"file_path"')) continue;
    try {
      const content = (JSON.parse(line) as { message?: { content?: Array<{ type?: string; name?: string; input?: { file_path?: string } }> } }).message?.content;
      for (const b of Array.isArray(content) ? content : []) {
        const file = b.type === "tool_use" && b.name === "Read" ? b.input?.file_path : undefined;
        if (file?.startsWith(`${repo}/`) && !out.includes(file.slice(repo.length + 1))) out.push(file.slice(repo.length + 1));
      }
    } catch {
      // a line still being written
    }
  }
  return out;
}

/** The laptop's own conversation for this session: the repo's newest, if it was written since the app opened it. */
function conversationSince(repo: string, since: number): string | null {
  const c = currentConversation(repo);
  return c && statSync(c.file).mtimeMs >= since ? c.file : null;
}

/** A session with no plan yet (the audit, the first questions): only the conversation is there to show. */
const emptyRun = (repo: string, name: string | undefined, log: string | null): WatchRun => ({
  playground: name ?? "",
  repo: basename(resolve(repo)),
  branch: name ? playgroundBranch(name) : "",
  goals: [],
  tasks: [],
  personas: [],
  played: {},
  target: 0.9,
  budget: { limit_usd: 0, spent_usd: 0 },
  rounds: [],
  claude: log ? claudeEvents(readFileSync(log, "utf8")) : [],
  commits: [],
});

function localRun(repo: string, pg: PlaygroundRef | undefined, since: number): WatchRun {
  const log = conversationSince(repo, since);
  if (pg && existsSync(planFile(pg))) {
    try {
      return watchRun(pg, undefined, log);
    } catch {
      // the plan is mid-edit: show the conversation until it reads again
    }
  }
  return emptyRun(repo, pg?.name, log);
}

/**
 * Which LLM keys are missing, and the form for each. Asking Runta is a network call and the app asks every couple of
 * seconds, so the answer is kept for a short while (a saved key clears it: submitJson).
 */
const KEYS_FRESH_MS = 20_000;
const keysCache = (repo: string) => join(tmpdir(), `open-mic-keys-${repoHash(repo)}.json`);
/** The next look asks Runta again. */
export const forgetKeyForms = (repo: string) => rmSync(keysCache(repo), { force: true });
async function storedKeys(repo: string, pg: PlaygroundRef): Promise<{ missing: string[]; forms: FormMeta[] }> {
  const file = keysCache(repo);
  try {
    const kept = JSON.parse(readFileSync(file, "utf8")) as { at: number; playground: string; missing: string[]; forms: FormMeta[] };
    if (Date.now() - kept.at < KEYS_FRESH_MS && kept.playground === pg.name) return kept;
  } catch {
    // nothing kept yet
  }
  const missing = await missingKeys(account(), readAgentConfig(repo), pg);
  const forms = missing.length ? (await keySteps(repo)).map(meta) : [];
  writeFileSync(file, JSON.stringify({ at: Date.now(), playground: pg.name, missing, forms }), { mode: 0o600 });
  return { missing, forms };
}

interface RemoteState {
  state: PlaygroundState;
  stop?: { reason: string; detail: string };
  pairs_per_round: { core: number; fresh: number };
  activity?: WindowFacts["activity"];
  move?: WindowFacts["agentMove"];
}

export interface StudioAnswer {
  playground?: string;
  where: WindowFacts["where"];
  run: WatchRun;
  /** What is the user's to do now, in order (window-view.ts todos). */
  todos: Todo[];
  /** The forms behind "open-mic login" and "open-mic keys", for the app to draw. */
  forms: FormMeta[];
  /** How the pull request is opened, and the user's part in it. Absent when the agent isn't on GitHub. */
  github?: GithubStep;
  /** Claude Code asked for the plan to be confirmed. */
  confirm: boolean;
  /** setup_playground_computer finished on the laptop: the agent moves to the playground computer now. */
  handoff?: string;
  /** The files opened so far, for a reading in progress. */
  opened?: string[];
  /** The repo's audit as it is now: it grows while the coding agent reads. */
  audit?: AuditRecord;
  /** Why the newest facts couldn't be read; the rest is still good. */
  problem?: string;
}

export async function studioJson(cwd: string) {
  const v = values();
  const repo = v.repo ?? cwd;
  // A session the app opened without a playground (a new one) takes the folder start_playground makes after that moment,
  // never an older playground's.
  const newest = newestPlayground(repo);
  const name = v.playground ?? (newest && statSync(playgroundDir({ repo, name: newest })).mtimeMs >= Number(v.since ?? 0) ? newest : undefined);
  const pg = name ? { repo, name } : undefined;
  const page = watchPage();
  const f: WindowFacts = {
    playground: name,
    auditDone: Boolean(findAuditText(repo)),
    planWritten: Boolean(pg && existsSync(planFile(pg))),
    configWritten: existsSync(join(repo, "open-mic.yaml")),
    where: page ? "the playground computer" : "your laptop",
    movedAt: v["moved-at"],
    playgroundComputer: Boolean(page),
  };
  let problem: string | undefined;
  let keyForms: FormMeta[] = [];
  let run: WatchRun;
  if (page) {
    try {
      const remote = await ask<RemoteState>(page, "/api/state");
      const over = remote.stop?.reason === "target_met" || remote.stop?.reason === "max_rounds";
      Object.assign(f, { activity: remote.activity, agentMove: remote.move, signedIn: true, missingKeys: [] });
      f.remote = {
        state: remote.state,
        pairsPerRound: remote.pairs_per_round.core + remote.pairs_per_round.fresh,
        stopped: over,
        asking: remote.stop && !over ? remote.stop.detail : undefined,
        started: true,
      };
      run = await ask<WatchRun>(page, "/api/watch");
      run.activity ??= remote.activity; // a computer set up by an older version says it only in its state
    } catch (err) {
      problem = `Can't reach the playground computer (${(err as Error).message}). Trying again.`;
      run = emptyRun(repo, name, null);
    }
  } else {
    f.activity = readActivity(repo);
    f.agentMove = readMove(repo);
    const confirm = readConfirm(repo);
    f.confirmAsked = Boolean(confirm && !confirm.confirmed_at && !confirm.change_requested_at && confirm.playground === name && f.planWritten);
    try {
      loadRuntaToken();
      f.signedIn = true;
    } catch {
      f.signedIn = false;
    }
    if (f.signedIn && f.configWritten && pg) {
      try {
        const keys = await storedKeys(repo, pg);
        f.missingKeys = keys.missing;
        keyForms = keys.forms;
      } catch (err) {
        problem = `Couldn't check your stored keys (${(err as Error).message}).`;
      }
    }
    run = localRun(repo, pg, Number(v.since ?? 0));
  }
  // One thing at a time: a key is asked for once we know whose, and Runta (where it is kept) comes first.
  const list = todos(f).filter((t) => t.text !== KEY_LATER && (t.command !== "open-mic keys" || keyForms.length));
  // Never in the way of the rest: without an answer, the card just isn't there yet.
  const github = pg && f.planWritten ? await githubFor(pg).catch(() => undefined) : undefined;
  if (github?.ask && f.signedIn !== false) list.push({ text: MOVES[github.ask], command: "github" });
  const made = pg && readTarget(pg)?.pr;
  if (made) run.pr ??= made;
  const forms: FormMeta[] = [];
  if (list.some((t) => t.command === "open-mic login")) forms.push(meta(loginStep()));
  if (list.some((t) => t.command === "open-mic keys")) forms.push(...keyForms);
  let handoff: string | undefined;
  try {
    handoff = !page && existsSync(handoffFile(repo)) ? (JSON.parse(readFileSync(handoffFile(repo), "utf8")) as { playground: string }).playground : undefined;
  } catch {
    handoff = undefined; // being written
  }
  const log = page || name ? null : conversationSince(repo, Number(v.since ?? 0));
  let audit: AuditRecord | undefined;
  try {
    audit = readAudit(repo);
  } catch {
    audit = undefined; // being written
  }
  const answer: StudioAnswer = {
    playground: name,
    where: f.where,
    run,
    todos: list,
    forms,
    confirm: Boolean(f.confirmAsked),
    ...(github && { github }),
    ...(audit && { audit }),
    ...(!name && log && { opened: filesOpened(readFileSync(log, "utf8"), repo) }),
    ...(handoff && { handoff }),
    ...(problem && { problem }),
  };
  console.log(JSON.stringify(answer));
}

export const stdin = () =>
  new Promise<string>((done) => {
    let text = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => (text += d));
    process.stdin.on("end", () => done(text.trim()));
  });

/**
 * One step of YOUR MOVE, done from the app: a Runta API key or an LLM key (checked with its provider, then saved, by the
 * same functions as open-mic login and open-mic keys), the plan confirmed, or the hand-off taken.
 */
export async function submitJson(cwd: string) {
  const v = values();
  const repo = v.repo ?? cwd;
  const form = v.form ?? "";
  const done = (o: object) => console.log(JSON.stringify(o));
  if (form.startsWith("github:")) return done(await submitGithub(form.slice("github:".length), repo, await stdin()));
  if (form === "confirm") {
    const confirm = readConfirm(repo);
    // What a miss does on each measure, as they left it. Written before the confirm: that is what locks the plan.
    const chosen = await stdin();
    if (confirm && chosen) {
      const scoring = ScoringSchema.parse(JSON.parse(chosen));
      editPlan(
        { repo, name: confirm.playground },
        (Object.keys(scoring) as Array<keyof typeof scoring>).map((id) => ({ path: ["scoring", id], value: scoring[id] })),
      );
    }
    if (confirm) writeConfirm(repo, { ...confirm, confirmed_at: new Date().toISOString() });
    return done({ ok: true, saved: "Plan confirmed" });
  }
  // They wrote to the agent instead of confirming: it stops waiting, reads what they wrote, and asks again.
  if (form === "plan-change") {
    const confirm = readConfirm(repo);
    if (confirm) writeConfirm(repo, { ...confirm, change_requested_at: new Date().toISOString() });
    return done({ ok: true });
  }
  if (form === "handoff-taken") {
    rmSync(handoffFile(repo), { force: true });
    return done({ ok: true });
  }
  const step = form === "login" ? loginStep() : (await keySteps(repo)).find((s) => s.id === form);
  if (!step) return done({ ok: false, refused: "That step is already done." });
  const value = await stdin();
  if (!value) return done({ ok: false, refused: "Nothing was entered." });
  const checked = await step.check(value);
  if (checked.refused) return done({ ok: false, refused: checked.refused });
  const saved = await step.save(value);
  forgetKeyForms(repo);
  done({ ok: true, saved, notes: checked.notes ?? [] });
}

/** A session's document. On Runta, the report is on the playground computer: read from there when the laptop has none. */
export async function docJson(cwd: string) {
  const v = values();
  const repo = v.repo ?? cwd;
  const pg = v.playground ? { repo, name: v.playground } : undefined;
  const local = v.id === "audit" ? findAuditText(repo) : pg ? join(playgroundDir(pg), "report.md") : undefined;
  if (local && existsSync(local)) return console.log(JSON.stringify({ text: readFileSync(local, "utf8") }));
  if (!pg || !process.env.OPEN_MIC_WATCH_URL) return console.log(JSON.stringify({}));
  try {
    const acct = account();
    const rt = (await acct.runta.runtimes.list(["running"])).find((r) => r.name === computerName("playground", pg));
    // A computer set up before the audit had its own folder has the report beside it.
    const there = v.id === "audit" ? ["audit/audit.md", "audit.md"] : [`${pg.name}/report.md`];
    const out = rt ? await sh(rt as unknown as RuntimeLike, `cd ${playgroundRepoPath(repo)}/.open-mic && { ${there.map((f) => `cat ${f} 2>/dev/null`).join(" || ")}; }`, 30) : undefined;
    console.log(JSON.stringify(out?.code === 0 ? { text: out.out } : {}));
  } catch {
    console.log(JSON.stringify({}));
  }
}

/** Saves the report as a PDF in Downloads, and answers where. The run is this Mac's, or the one on the playground computer. */
export async function pdfJson(cwd: string) {
  const v = values();
  const repo = v.repo ?? cwd;
  const page = watchPage();
  if (!v.playground) throw new Error("which playground?");
  const run = page ? await ask<WatchRun>(page, "/api/watch") : watchRun({ repo, name: v.playground }, undefined, null);
  const pdf = await reportPdf(run);
  if (!pdf) return console.log(JSON.stringify({ ok: false, why: "No test has finished yet, so there is nothing to save." }));
  // Never over a file that is there: "… 2.pdf", as a browser would.
  const name = pdfName(run).replace(/\.pdf$/, "");
  const free = (n: number): string => {
    const file = join(homedir(), "Downloads", `${name}${n > 1 ? ` ${n}` : ""}.pdf`);
    return existsSync(file) ? free(n + 1) : file;
  };
  const file = free(1);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pdf);
  console.log(JSON.stringify({ ok: true, file }));
}
