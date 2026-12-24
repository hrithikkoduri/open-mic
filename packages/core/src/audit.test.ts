import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addFinding, agentName, auditTextFile, findAuditText, linkSession, openAudit, pickedFindings, readAudit, saveAudit, saveWebsiteAudit } from "./audit.ts";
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

  it("takes over the website's audit whole when there is none, with a report to read", () => {
    const dir = repo();
    const { findings, ...facts } = audit("It never makes up a number.");
    const site = { version: 1 as const, repo: { slug: "virattt/dexter", sha: "534f6be455523c" }, read_at: "2026-12-24T10:00:00.000Z", ...facts, findings };
    const saved = saveWebsiteAudit(dir, site);
    expect(saved).toMatchObject({ repo: { slug: "virattt/dexter" }, read_at: site.read_at });
    expect(saved.findings[0]).toMatchObject({ id: 1, from: "website", sessions: [] });
    const text = readFileSync(auditTextFile(dir), "utf8");
    expect(text).toContain("# Audit: Dexter");
    expect(text).toContain("1. **It never makes up a number.** Nothing stops it. (`src/agent.ts:12`)");
    expect(agentName(dir)).toBe("Dexter");
  });

  it("only adds the website's findings when the agent was read here later", () => {
    const dir = repo();
    saveAudit(dir, { ...audit("It asks before it deletes."), keys: 2 }, { read_at: "2026-12-24T12:00:00.000Z" });
    linkSession(dir, 1, "deletes");
    const both = saveWebsiteAudit(dir, {
      version: 1,
      repo: { slug: "virattt/dexter", sha: "534f6be" },
      read_at: "2026-12-24T10:00:00.000Z",
      ...audit("It asks before it deletes", "It cites real sources."),
    });
    expect(both).toMatchObject({ keys: 2, read_at: "2026-12-24T12:00:00.000Z" });
    expect(both.findings.map((f) => [f.from, f.sessions])).toEqual([
      ["audit", ["deletes"]],
      ["website", []],
    ]);
  });

  it("gives a finding from an older audit its scenario, from a newer read of the same rule", () => {
    const dir = repo();
    saveAudit(dir, audit("It never makes up a number."));
    const { findings, ...facts } = audit("It never makes up a number.");
    saveAudit(dir, { ...facts, findings: [{ ...findings[0], scenario: "Someone asks for a price it can't find." }] });
    expect(readAudit(dir)!.findings).toMatchObject([{ id: 1, scenario: "Someone asks for a price it can't find." }]);
  });

  it("finds what was picked, and refuses what is gone", () => {
    const dir = repo();
    saveAudit(dir, audit("It asks before it deletes.", "It cites real sources."));
    expect(pickedFindings(dir, { findings: [2], cheaper: false }).map((f) => f.rule)).toEqual(["It cites real sources"]);
    expect(pickedFindings(dir, { findings: [], cheaper: true })).toEqual([]);
    expect(() => pickedFindings(dir, { findings: [1, 9], cheaper: false })).toThrow("isn't in the audit any more");
  });
});
