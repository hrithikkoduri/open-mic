import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { wholeHistory } from "@open-mic/core";
import { cloneFolder, download, githubSlug } from "./app-agents.ts";

describe("a GitHub link", () => {
  it("is read however it is written", () => {
    for (const link of ["https://github.com/virattt/dexter", "github.com/virattt/dexter.git", " https://www.github.com/virattt/dexter/tree/main/src ", "git@github.com:virattt/dexter.git"])
      expect(githubSlug(link)).toBe("virattt/dexter");
  });
  it("is refused when it is anything else", () => {
    for (const link of ["virattt/dexter", "https://github.com/virattt", "https://gitlab.com/a/b", "https://evil.com/github.com/a/b", "github.com/a/..", "--upload-pack=x", ""])
      expect(githubSlug(link)).toBeUndefined();
  });
});

describe("where a clone goes", () => {
  it("is the repo's name, the clone already there, or name-owner beside another repo of that name", () => {
    const dir = mkdtempSync(join(tmpdir(), "open-mic-clones-"));
    expect(cloneFolder("a/agent", dir)).toEqual({ folder: join(dir, "agent"), there: false });
    mkdirSync(join(dir, "agent"));
    const at = (f: string) => (f === join(dir, "agent") ? "a/agent" : undefined);
    expect(cloneFolder("A/Agent".toLowerCase(), dir, at)).toEqual({ folder: join(dir, "agent"), there: true });
    expect(cloneFolder("b/agent", dir, at)).toEqual({ folder: join(dir, "agent-b"), there: false });
    mkdirSync(join(dir, "agent-b"));
    expect(() => cloneFolder("b/agent", dir, at)).toThrow("taken by something else");
  });
});

describe("a download", () => {
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  function origin() {
    const dir = mkdtempSync(join(tmpdir(), "open-mic-origin-"));
    git(dir, "init", "-q", "-b", "main");
    for (const n of ["one", "two", "three"]) {
      writeFileSync(join(dir, "a.txt"), n);
      git(dir, "add", ".");
      git(dir, "commit", "-qm", n);
    }
    git(dir, "branch", "side", "HEAD~1");
    return `file://${dir}`;
  }

  it("has the newest code at once and all of its history soon after, in place of one that was cut off", () => {
    const dir = mkdtempSync(join(tmpdir(), "open-mic-clones-"));
    mkdirSync(join(dir, ".agent.downloading", "half"), { recursive: true });
    const folder = join(dir, "agent");
    download(origin(), folder);
    expect(existsSync(join(folder, "a.txt"))).toBe(true);
    expect(existsSync(join(dir, ".agent.downloading"))).toBe(false);
    expect(wholeHistory(folder)).toBe(true);
    expect(git(folder, "rev-list", "--count", "HEAD")).toBe("3");
    expect(git(folder, "branch", "-r")).toContain("origin/side");
  });

  it("leaves a shallow clone of the user's own as it is", () => {
    const dir = mkdtempSync(join(tmpdir(), "open-mic-clones-"));
    git(dir, "clone", "-q", "--depth", "1", origin(), "mine");
    expect(wholeHistory(join(dir, "mine"))).toBe(false);
    expect(git(join(dir, "mine"), "rev-list", "--count", "HEAD")).toBe("1");
  });
});
