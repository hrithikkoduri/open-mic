import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeLaunchScript, currentConversation, projectsDirName } from "./carry-conversation.ts";

describe("currentConversation", () => {
  it("finds the newest conversation in the repo's Claude Code projects folder", () => {
    const home = mkdtempSync(join(tmpdir(), "apl-home-"));
    const repo = "/Users/someone/dev/airline-agent-m5";
    const dir = join(home, ".claude", "projects", projectsDirName(repo));
    mkdirSync(join(dir, "memory"), { recursive: true });
    writeFileSync(join(dir, "old.jsonl"), "{}\n");
    writeFileSync(join(dir, "new.jsonl"), "{}\n");
    utimesSync(join(dir, "old.jsonl"), new Date(1000), new Date(1000));
    expect(projectsDirName(repo)).toBe("-Users-someone-dev-airline-agent-m5");
    expect(currentConversation(repo, home)).toEqual({ id: "new", file: join(dir, "new.jsonl") });
    expect(currentConversation("/nowhere", home)).toBeUndefined();
  });
});

describe("claudeLaunchScript", () => {
  it("resumes the laptop conversation the first time, then continues the latest one", () => {
    const script = claudeLaunchScript({ playground: "wrong-booking", repoPath: "/work/airline-agent-m5", conversationId: "abc-123" });
    expect(script.startsWith("#!/bin/bash -l\n")).toBe(true);
    expect(script).toContain("cd '/work/airline-agent-m5'");
    expect(script).toContain("export IS_SANDBOX=1");
    expect(script).toContain("then exec claude --dangerously-skip-permissions --continue; fi");
    expect(script).toMatch(/exec claude --dangerously-skip-permissions --resume abc-123 'agent playground: .*playground wrong-booking.*Call rounds_guide and follow it\.'/);
  });

  it("starts a fresh conversation when none was carried over", () => {
    expect(claudeLaunchScript({ playground: "p", repoPath: "/work/r" })).toMatch(/exec claude --dangerously-skip-permissions 'agent playground:/);
  });
});
