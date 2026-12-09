import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { playgroundCommits } from "./watch-data.ts";

const BRANCH = "agent-playground/wrong-booking";
function repoWithBase() {
  const repo = mkdtempSync(join(tmpdir(), "apl-watch-"));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "ignore" });
  const commit = (text: string, message: string) => {
    writeFileSync(join(repo, "tools.py"), text);
    git("add", "tools.py");
    git("commit", "-q", "-m", message);
  };
  git("init", "-q", "-b", "main");
  commit("old\n", "the agent as the user wrote it");
  return { repo, git, commit };
}

describe("playgroundCommits", () => {
  it("lists only the commits the playground's branch added, oldest first, with their files", () => {
    const { repo, git, commit } = repoWithBase();
    git("checkout", "-q", "-b", BRANCH);
    commit("new\n", "agent-playground wrong-booking round 1: check the booking");
    commit("new\nmore\n", "Add Agent Playground report for wrong-booking");
    expect(playgroundCommits(repo, BRANCH)).toMatchObject([
      { subject: "agent-playground wrong-booking round 1: check the booking", round: 1, files: [{ path: "tools.py", status: "M", added: 1, removed: 1 }] },
      { subject: "Add Agent Playground report for wrong-booking", files: [{ path: "tools.py", added: 1, removed: 0 }] },
    ]);
  });

  it("shows nothing when the branch has no fixes yet, or there is no other branch to compare with", () => {
    const { repo, git } = repoWithBase();
    git("checkout", "-q", "-b", BRANCH);
    expect(playgroundCommits(repo, BRANCH)).toEqual([]);
    git("branch", "-q", "-D", "main");
    expect(playgroundCommits(repo, BRANCH)).toEqual([]);
    expect(playgroundCommits(tmpdir(), BRANCH)).toEqual([]);
  });
});
