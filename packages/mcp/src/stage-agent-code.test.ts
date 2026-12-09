import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { isOwnPath, keepOutOfGit } from "@open-mic/core";
import { repoArchive } from "@open-mic/runta";
import { stageAgentCode } from "./stage-agent-code.ts";

const put = (repo: string, path: string, body: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), body);
};
const git = (repo: string, ...args: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: repo, encoding: "utf8" }).trim();

/** An agent's repo with one commit, then a round's worth of work: a fix to the agent, and Open Mic's own files. */
function repoAfterARound() {
  const repo = mkdtempSync(join(tmpdir(), "open-mic-stage-"));
  git(repo, "init", "-q");
  put(repo, ".gitignore", "node_modules/\n");
  put(repo, "src/agent.ts", "export const answer = 1;\n");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "init");
  put(repo, "src/agent.ts", "export const answer = 2;\n"); // the fix
  put(repo, "src/formatters.test.ts", "// a test the fix added\n");
  put(repo, "open-mic.yaml", "adapter: npx tsx .open-mic/adapter.ts\n");
  put(repo, ".open-mic/adapter.ts", "// adapter\n");
  put(repo, ".open-mic/audit.md", "# audit\n");
  put(repo, ".open-mic/activity.json", "{}\n");
  put(repo, ".open-mic/audit-risks/plan.yaml", "version: 1\n");
  put(repo, ".open-mic/audit-risks/seed/memory.md", "likes ETFs\n");
  put(repo, ".open-mic/audit-risks/report.md", "# report\n");
  put(repo, ".open-mic/audit-risks/state/round-1/pair-0.json", "{}\n");
  put(repo, "OPEN_MIC_REPORT.md", "# an older version's report\n");
  return repo;
}

describe("a round's commit", () => {
  it("holds the fixes to the agent's code and nothing of Open Mic's", () => {
    const repo = repoAfterARound();
    expect(stageAgentCode(repo).sort()).toEqual(["src/agent.ts", "src/formatters.test.ts"]);
    git(repo, "commit", "-qm", "round 1");
    expect(git(repo, "show", "--name-only", "--format=", "HEAD").split("\n").sort()).toEqual(["src/agent.ts", "src/formatters.test.ts"]);
    // Nothing of ours shows up as waiting, and the repo's own .gitignore is as the user wrote it.
    expect(git(repo, "status", "--porcelain")).toBe("");
    expect(readFileSync(join(repo, ".gitignore"), "utf8")).toBe("node_modules/\n");
  });

  it("stages nothing when only the test setup changed", () => {
    const repo = repoAfterARound();
    stageAgentCode(repo);
    git(repo, "commit", "-qm", "round 1");
    put(repo, ".open-mic/audit-risks/plan.yaml", "version: 1\nseed: 4\n");
    put(repo, ".open-mic/adapter.ts", "// adapter, fixed\n");
    expect(stageAgentCode(repo)).toEqual([]);
  });

  it("leaves Open Mic's files out even where an older version committed them, or someone staged them", () => {
    const repo = repoAfterARound();
    git(repo, "add", "-A"); // what versions before 0.1.76 did
    git(repo, "commit", "-qm", "round 1, the old way");
    put(repo, "src/agent.ts", "export const answer = 3;\n");
    put(repo, ".open-mic/audit-risks/plan.yaml", "version: 1\nseed: 9\n");
    put(repo, ".open-mic/new-notes.md", "notes\n");
    git(repo, "add", "-f", ".open-mic/new-notes.md");
    expect(stageAgentCode(repo)).toEqual(["src/agent.ts"]);
  });
});

describe("Open Mic's own files", () => {
  it("knows which paths are its own", () => {
    expect([".open-mic/adapter.ts", ".open-mic/x/plan.yaml", "open-mic.yaml", "OPEN_MIC_REPORT.md"].every(isOwnPath)).toBe(true);
    expect(["src/open-mic.yaml", ".open-michael/a.ts", "open-mic.yaml.bak", ".gitignore", "src/agent.ts"].some(isOwnPath)).toBe(false);
  });

  it("is told to git once, in the clone's own ignore file, and in a worktree in the main clone's", () => {
    const repo = repoAfterARound();
    keepOutOfGit(repo);
    keepOutOfGit(repo);
    const exclude = readFileSync(join(repo, ".git", "info", "exclude"), "utf8");
    expect(exclude.match(/^\/\.open-mic\/$/gm)).toHaveLength(1);
    expect(exclude).toContain("/open-mic.yaml\n/OPEN_MIC_REPORT.md\n");

    const main = mkdtempSync(join(tmpdir(), "open-mic-main-"));
    git(main, "init", "-q");
    put(main, "a.txt", "a\n");
    git(main, "add", ".");
    git(main, "commit", "-qm", "init");
    const tree = join(mkdtempSync(join(tmpdir(), "open-mic-tree-")), "wt");
    git(main, "worktree", "add", "-q", tree);
    put(tree, ".open-mic/adapter.ts", "// adapter\n");
    keepOutOfGit(tree);
    expect(git(tree, "status", "--porcelain")).toBe("");
    keepOutOfGit(mkdtempSync(join(tmpdir(), "open-mic-nogit-"))); // not a repo: nothing to do, no error
  });

  it("still travel to the computers on Runta, without the results", () => {
    const repo = repoAfterARound();
    stageAgentCode(repo);
    git(repo, "commit", "-qm", "round 1");
    const sent = repoArchive(repo).files.sort();
    expect(sent).toEqual([
      ".gitignore",
      ".open-mic/activity.json",
      ".open-mic/adapter.ts",
      ".open-mic/audit-risks/plan.yaml",
      ".open-mic/audit-risks/report.md",
      ".open-mic/audit-risks/seed/memory.md",
      ".open-mic/audit.md",
      "open-mic.yaml",
      "src/agent.ts",
      "src/formatters.test.ts",
    ]);
  });
});
