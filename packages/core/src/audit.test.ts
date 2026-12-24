import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addFinding, agentName, auditTextFile, findAuditText, linkSession, openAudit, readAudit, saveAudit } from "./audit.ts";
import type { NewAudit, NewFinding } from "./audit-record.ts";
import { listPlaygrounds, nameProblem } from "./playgrounds.ts";

const repo = () => mkdtempSync(join(tmpdir(), "open-mic-audit-"));
const finding = (rule: string): NewFinding => ({ rule, risk: "Nothing stops it.", proof: [{ file: "src/agent.ts", line: 12 }] });
const audit = (...rules: string[]): NewAudit => ({
  agent: { name: "Dexter", about: "A finance agent." },
  keys: 0,
  outside: [{ name: "Exa", what: "Searches the web", proof: { file: "src/exa.ts", line: 3 } }],
  wastes: [],
  tools: [{ name: "cron", does: "manages alerts", changes: "Scheduled alerts", asks: "no" }],
  findings: rules.map(finding),
});

describe("the audit", () => {
  it("numbers its findings and remembers which sessions tested each", () => {
    const dir = repo();
    saveAudit(dir, audit("It never makes up a number.", "It only removes the alert you meant."));
    linkSession(dir, 2, "wrong-alert");
    linkSession(dir, 2, "wrong-alert");
    expect(readAudit(dir)!.findings.map((f) => [f.id, f.from, f.sessions])).toEqual([
      [1, "audit", []],
      [2, "audit", ["wrong-alert"]],
    ]);
    expect(() => linkSession(dir, 9, "wrong-alert")).toThrow("no finding 9");
  });

  it("grows when the user asks about something else, in the data and in the report", () => {
    const dir = repo();
    openAudit(dir);
    writeFileSync(auditTextFile(dir), "# Audit\n");
    saveAudit(dir, audit("It never makes up a number."));
    const asked = addFinding(dir, { ...finding("It says so when a payment fails."), question: "What if a payment fails?" });
    addFinding(dir, finding("It asks before it deletes."));
    expect(asked).toMatchObject({ id: 2, rule: "It says so when a payment fails", from: "asked", question: "What if a payment fails?" });
    expect(addFinding(dir, finding("it says so when a payment fails")).id).toBe(2); // the same thing again adds nothing
    const report = readFileSync(auditTextFile(dir), "utf8");
    expect(report.match(/## Asked later/g)).toHaveLength(1);
    expect(report).toContain("- **It says so when a payment fails.** Nothing stops it. (`src/agent.ts:12`)");
  });

  it("adds the website's findings to an audit that is already there, and loses nothing", () => {
    const dir = repo();
    saveAudit(dir, audit("It never makes up a number."));
    linkSession(dir, 1, "made-up-numbers");
    const both = saveAudit(dir, { ...audit("It never makes up a number!", "It cites real sources."), keys: 1 }, { from: "website", version: { slug: "virattt/dexter", sha: "534f6be" } });
    expect(both.keys).toBe(1);
    expect(both.findings.map((f) => [f.id, f.from, f.sessions])).toEqual([
      [1, "audit", ["made-up-numbers"]],
      [2, "website", []],
    ]);
  });

  it("counts a tool as reading only when it has nothing to ask about, whatever words were used", () => {
    const dir = repo();
    const read = { name: "faq", does: "looks up answers", changes: "Nothing", asks: "n/a" as const };
    expect(saveAudit(dir, { ...audit("It cites real sources."), tools: [read] }).tools[0].changes).toBe("");
  });

  it("knows the agent's name from the audit, an older report's title, or the folder", () => {
    const dir = repo();
    expect(agentName(dir)).toBe(dir.split("/").pop());
    openAudit(dir);
    writeFileSync(auditTextFile(dir), "# Open Mic audit: dexter\n");
    expect(agentName(dir)).toBe("Dexter");
    saveAudit(dir, { ...audit("It cites real sources."), agent: { name: "Dexter Pro", about: "Finance." } });
    expect(agentName(dir)).toBe("Dexter Pro");
  });

  it("finds an older report where it used to be, and moves it into the folder once", () => {
    const dir = repo();
    mkdirSync(join(dir, ".open-mic"));
    writeFileSync(join(dir, ".open-mic", "audit.md"), "# Older audit\n");
    expect(readFileSync(findAuditText(dir)!, "utf8")).toBe("# Older audit\n");
    openAudit(dir);
    expect(existsSync(join(dir, ".open-mic", "audit.md"))).toBe(false);
    expect(findAuditText(dir)).toBe(auditTextFile(dir));
    expect(readAudit(dir)).toBeUndefined();
  });

  it("keeps its folder to itself: no session can be called audit", () => {
    const dir = repo();
    openAudit(dir);
    expect(listPlaygrounds(dir)).toEqual([]);
    expect(nameProblem("audit")).toContain("the audit's own folder");
  });
});
