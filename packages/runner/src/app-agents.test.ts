import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cloneFolder, githubSlug } from "./app-agents.ts";

describe("a GitHub link", () => {
  it("is read however it is written", () => {
    for (const link of ["https://github.com/virattt/dexter", "github.com/virattt/dexter.git", " https://www.github.com/virattt/dexter/tree/main/src ", "git@github.com:virattt/dexter.git"]) expect(githubSlug(link)).toBe("virattt/dexter");
  });
  it("is refused when it is anything else", () => {
    for (const link of ["virattt/dexter", "https://github.com/virattt", "https://gitlab.com/a/b", "https://evil.com/github.com/a/b", "github.com/a/..", "--upload-pack=x", ""]) expect(githubSlug(link)).toBeUndefined();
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
