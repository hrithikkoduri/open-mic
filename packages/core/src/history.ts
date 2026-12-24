// A repo downloaded for the app comes with its newest code first, so it opens at once; its history follows behind. Only
// clones the app made are touched: the user's own shallow clone stays as they made it.
import { execFileSync, spawn } from "node:child_process";

const MARK = "open-mic.history-to-come";
const WAIT_MS = 60_000;
const git = (repo: string, ...args: string[]) =>
  execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();
const FILL = ["fetch", "--quiet", "--unshallow"];

const shallow = (repo: string): boolean => {
  try {
    return git(repo, "rev-parse", "--is-shallow-repository") === "true";
  } catch {
    return false; // not a git repo
  }
};
const ours = (repo: string): boolean => {
  try {
    return git(repo, "config", "--get", MARK) === "true";
  } catch {
    return false; // not set
  }
};

/** Right after a download of the newest code: gets every branch's history, without keeping anyone waiting. */
export function fetchHistoryBehind(repo: string) {
  git(repo, "config", MARK, "true");
  git(repo, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  spawn("git", FILL, { cwd: repo, detached: true, stdio: "ignore", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } })
    .on("error", () => {}) // asked for again when it is needed
    .unref();
}

/** For what reads all of the history: waits for it, or gets it when the download behind never finished. */
export function wholeHistory(repo: string, waitMs = WAIT_MS): boolean {
  const until = Date.now() + waitMs;
  while (shallow(repo) && ours(repo) && Date.now() < until) {
    try {
      git(repo, ...FILL);
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); // the one behind holds it, or there is no network
    }
  }
  return !shallow(repo);
}
