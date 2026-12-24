import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addFinding, readAudit, saveAudit } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { missingLines } from "./audit-tools.ts";
import { startPlayground } from "./playground-tools.ts";

const repo = () => {
  const dir = mkdtempSync(join(tmpdir(), "open-mic-audit-tools-"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "agent.ts"), "one\ntwo\nthree");
  return dir;
};
const audited = (dir: string) =>
  saveAudit(dir, {
    agent: { name: "Dexter", about: "A finance agent." },
    keys: 0,
    outside: [],
    wastes: [],
    tools: [],
    findings: [{ rule: "It only removes the alert you meant", risk: "Removing one never asks.", proof: [{ file: "src/agent.ts", line: 2 }] }],
  });

describe("a claim's lines", () => {
  it("must be in the repo: not past the file's end, not a missing file, not outside it", () => {
    const at = (file: string, line: number) => ({ file, line });
    expect(missingLines(repo(), [at("src/agent.ts", 3), undefined, at("src/agent.ts", 4), at("src/gone.ts", 1), at("../../etc/hosts", 1)])).toEqual([
      "src/agent.ts:4",
      "src/gone.ts:1",
      "../../etc/hosts:1",
    ]);
  });
});

describe("a session from a finding", () => {
  it("takes the finding as its goal, and the finding remembers it", () => {
    const dir = repo();
    audited(dir);
    const started = startPlayground(dir, "wrong-alert", undefined, undefined, { findings: [1], costRound: false });
    expect(started.ok && !started.exists && started.guide).toContain("It only removes the alert you meant (from the audit: Removing one never asks.)");
    expect(started.ok && !started.exists && started.guide).toContain("set optimize_tokens: false");
    expect(readAudit(dir)!.findings[0].sessions).toEqual(["wrong-alert"]);
  });

  it("holds everything the user picked, each as a goal, and all of them remember it", () => {
    const dir = repo();
    audited(dir);
    addFinding(dir, { rule: "It says when it failed", risk: "Failures are hidden.", scenario: "The network is down.", proof: [{ file: "src/agent.ts", line: 3 }] });
    const started = startPlayground(dir, "alerts", undefined, undefined, { findings: [1, 2], costRound: true });
    const guide = started.ok && !started.exists && started.guide;
    expect(guide).toContain("2 things the user picked from the audit");
    expect(guide).toContain("- It says when it failed (from the audit: Failures are hidden.) The user was shown this scenario, so make it one of the tasks: The network is down.");
    expect(guide).toContain("keep optimize_tokens: true");
    expect(readAudit(dir)!.findings.map((f) => f.sessions)).toEqual([["alerts"], ["alerts"]]);
  });

  it("can be about its cost alone", () => {
    const started = startPlayground(repo(), "lower-cost", undefined, undefined, { costRound: true });
    expect(started.ok && !started.exists && started.guide).toContain("They only picked cutting what it costs");
  });

  it("makes nothing when the audit has no such finding", () => {
    const dir = repo();
    audited(dir);
    expect(startPlayground(dir, "wrong-alert", undefined, undefined, { findings: [1, 7] })).toEqual({ ok: false, error: "the audit has no finding 7" });
    expect(existsSync(join(dir, ".open-mic", "wrong-alert"))).toBe(false);
    expect(readAudit(dir)!.findings[0].sessions).toEqual([]);
  });
});
