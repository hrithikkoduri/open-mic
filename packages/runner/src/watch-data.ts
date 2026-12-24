// The run as the watch page shows it (SPEC §5.6), read from this computer on each request: the plan and state files,
// each pair's own file (finished, or the turns so far), Claude Code's session log, and the commits on the
// playground's branch. A commit's diff and a finished pair never change, so those are read once.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import {
  agentName,
  assembleRun,
  commitRound,
  parsePatch,
  playgroundBranch,
  readActivity,
  readBehind,
  readTestFixes,
  reportFile,
  ReportWords,
  tokenFindingsFile,
  type PlaygroundRef,
  type TokenFindings,
  type WatchCommit,
  type WatchFile,
  type WatchPairFile,
  type WatchRun,
} from "@open-mic/core";
import { currentConversation, readPlan } from "@open-mic/runta";
import { livePath, pairPath, readState } from "./state.ts";

const MAX_COMMITS = 40;
const finishedPairs = new Map<string, WatchPairFile>();
const commitFiles = new Map<string, WatchFile[]>();

function git(repo: string, ...args: string[]): string {
  try {
    return execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 32 * 1024 * 1024 });
  } catch {
    return ""; // not a git repo, or no such branch yet: no commits to show
  }
}

/** The commits only the playground's branch has: everything on it that no other branch (local or remote) holds. */
export function playgroundCommits(repo: string, branch: string): WatchCommit[] {
  const others = git(repo, "for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes")
    .split("\n")
    .filter((ref) => ref && !ref.endsWith(`/${branch}`) && !ref.endsWith("/HEAD"));
  if (!others.length) return []; // nothing to compare with: its own commits can't be told from the history it started on
  const log = git(repo, "log", `--max-count=${MAX_COMMITS}`, "--reverse", "--format=%H%x09%cI%x09%s", `refs/heads/${branch}`, "--not", ...others);
  return log
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, at, ...subject] = line.split("\t");
      if (!commitFiles.has(sha)) commitFiles.set(sha, parsePatch(git(repo, "show", "--format=", "--patch", sha)));
      return { sha: sha.slice(0, 7), at, subject: subject.join("\t"), round: commitRound(subject.join("\t")), files: commitFiles.get(sha) ?? [] };
    });
}

const tokenFindings = (pg: PlaygroundRef): TokenFindings | undefined => {
  try {
    return existsSync(tokenFindingsFile(pg)) ? (JSON.parse(readFileSync(tokenFindingsFile(pg), "utf8")) as TokenFindings) : undefined;
  } catch {
    return undefined; // being written
  }
};

/** What the coding agent wrote about the run (write_report), when it has. A report from before then has only numbers. */
const reportWords = (pg: PlaygroundRef): ReportWords | undefined => {
  try {
    return ReportWords.safeParse((JSON.parse(readFileSync(reportFile(pg), "utf8")) as { words?: unknown }).words).data;
  } catch {
    return undefined; // not written, or being written
  }
};

const readJson = (path: string): WatchPairFile | undefined => {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as WatchPairFile;
  } catch {
    return undefined; // being written right now: the next request gets it
  }
};

/** claudeLog: the session log to show instead of the repo's newest one (the desktop app's: only the conversation it opened); null for none. */
export function watchRun(pg: PlaygroundRef, home?: string, claudeLog?: string | null): WatchRun {
  const plan = readPlan(pg);
  const branch = playgroundBranch(pg.name);
  const log = claudeLog === undefined ? currentConversation(pg.repo, home)?.file : (claudeLog ?? undefined);
  return assembleRun({
    playground: pg.name,
    repo: basename(resolve(pg.repo)),
    agent: agentName(pg.repo),
    activity: readActivity(pg.repo),
    behind: readBehind(pg),
    branch,
    plan,
    state: readState(pg, plan),
    pairFile(round, taskId, personaId) {
      const done = pairPath(pg, round, taskId, personaId);
      if (finishedPairs.has(done)) return finishedPairs.get(done);
      if (existsSync(done)) {
        const run = readJson(done);
        if (run) finishedPairs.set(done, run);
        return run;
      }
      const live = livePath(pg, round, taskId, personaId);
      return existsSync(live) ? readJson(live) : undefined;
    },
    claudeLog: log && existsSync(log) ? readFileSync(log, "utf8") : "",
    commits: playgroundCommits(pg.repo, branch),
    testFixes: readTestFixes(pg),
    tokenFindings: tokenFindings(pg),
    report: reportWords(pg),
  });
}
