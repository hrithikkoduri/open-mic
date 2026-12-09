// What a round's commit holds: the changes to the agent's code, and nothing of Open Mic's. The pull request a run
// ends in is the fixes that make the agent better; the plan, the adapter, the seed data and the report are ours.
import { execFileSync } from "node:child_process";
import { keepOutOfGit, OWN_PATHS } from "@open-mic/core";

const git = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();

/** Stages every change in the repo except Open Mic's own files, and returns the staged paths. */
export function stageAgentCode(repo: string): string[] {
  // Git leaves our files alone from here on, in this clone only: the repo's .gitignore is not touched for our sake.
  keepOutOfGit(repo);
  git(repo, "add", "-A", "--", ".");
  // Whatever of ours got staged all the same (an older version committed these files, or someone added them by hand)
  // goes back to how the last commit has it.
  git(repo, "reset", "-q", "--", ...OWN_PATHS);
  return git(repo, "diff", "--cached", "--name-only").split("\n").filter(Boolean);
}
