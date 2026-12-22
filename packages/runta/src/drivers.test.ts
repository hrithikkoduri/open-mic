import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeLaunchScript } from "./carry-conversation.ts";
import { currentCodexSession, driverOfClient, everythingCommand } from "./drivers.ts";

describe("drivers", () => {
  it("tells Codex from Claude Code by the MCP client's name", () => {
    expect(driverOfClient("codex-mcp-client")).toBe("codex");
    expect(driverOfClient("claude-code")).toBe("claude");
    expect(driverOfClient(undefined)).toBe("claude");
  });

  it("starts each in Everything mode", () => {
    expect(everythingCommand("codex", ["resume", "--last"])).toBe("codex --dangerously-bypass-approvals-and-sandbox resume --last");
    expect(everythingCommand("claude", ["--continue"])).toBe("claude --dangerously-skip-permissions --continue");
  });

  it("writes a Codex launch script that resumes the carried session, then continues the latest", () => {
    const script = claudeLaunchScript({ playground: "refunds", repoPath: "/work/agent", conversationId: "abc", driver: "codex" });
    expect(script).toContain("exec codex --dangerously-bypass-approvals-and-sandbox resume --last");
    expect(script).toContain("exec codex --dangerously-bypass-approvals-and-sandbox resume abc 'open mic: setup_playground_computer finished. You are now Codex on the playground computer");
  });

  it("finds the newest Codex session that ran in this repo", () => {
    const home = mkdtempSync(join(tmpdir(), "open-mic-codex-"));
    const day = join(home, ".codex", "sessions", "2026", "12", "22");
    mkdirSync(day, { recursive: true });
    const meta = (id: string, cwd: string) => JSON.stringify({ type: "session_meta", payload: { id, cwd } }) + "\n";
    writeFileSync(join(day, "rollout-2026-12-22T01-00-00-aaa.jsonl"), meta("aaa", "/Users/me/other"));
    writeFileSync(join(day, "rollout-2026-12-22T02-00-00-bbb.jsonl"), meta("bbb", "/Users/me/agent"));
    const prev = process.env.CODEX_HOME;
    delete process.env.CODEX_HOME;
    try {
      expect(currentCodexSession("/Users/me/agent", home)).toEqual({ id: "bbb", file: join(day, "rollout-2026-12-22T02-00-00-bbb.jsonl"), relative: "2026/12/22/rollout-2026-12-22T02-00-00-bbb.jsonl" });
      expect(currentCodexSession("/Users/me/none", home)).toBeUndefined();
    } finally {
      if (prev) process.env.CODEX_HOME = prev;
    }
  });
});
