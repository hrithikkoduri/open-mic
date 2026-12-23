import { describe, expect, it } from "vitest";
import { gitInstalled, readiness } from "./app-machine.ts";

describe("gitInstalled", () => {
  const answers =
    (table: Record<string, string | undefined>) =>
    (cmd: string, ...args: string[]) =>
      table[[cmd, ...args].join(" ")];
  it("does not count Apple's stand-in git until the developer tools are installed", () => {
    expect(gitInstalled("darwin", answers({ "which git": "/usr/bin/git" }))).toBe(false);
    expect(gitInstalled("darwin", answers({ "which git": "/usr/bin/git", "xcode-select -p": "/Library/Developer/CommandLineTools" }))).toBe(true);
  });
  it("counts a git from elsewhere, and any git off a Mac", () => {
    expect(gitInstalled("darwin", answers({ "which git": "/opt/homebrew/bin/git", "git --version": "git version 2.50.0" }))).toBe(true);
    expect(gitInstalled("win32", answers({ "git --version": "git version 2.50.0.windows.1" }))).toBe(true);
    expect(gitInstalled("win32", answers({}))).toBe(false);
  });
});

describe("readiness", () => {
  const base = { version: "1", git: true, claude: { installed: false }, codex: { installed: false } };
  it("needs git and one agent with Open Mic working in it", () => {
    expect(readiness(base)).toBe(false);
    expect(readiness({ ...base, claude: { installed: true } })).toBe(true);
    expect(readiness({ ...base, claude: { installed: true, problem: "the Open Mic plugin isn't installed in Claude Code" } })).toBe(false);
    expect(readiness({ ...base, claude: { installed: true, problem: "x" }, codex: { installed: true } })).toBe(true);
    expect(readiness({ ...base, git: false, codex: { installed: true } })).toBe(false);
  });
});
