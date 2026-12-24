// The audit of the repo's agent: one for the repo, kept and added to. Each thing it found can be tested by a session
// (a playground), and remembers which ones did.
//   .open-mic/audit/audit.md        the report, to read
//   .open-mic/audit/findings.json   the same, as data: what the agent is and can do, and the findings (AuditRecord)
// The website's audit (site/audit) hands over the same AuditRecord, so an audit begun there goes on here.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { AuditRecord, type Finding, type NewAudit, type NewFinding } from "./audit-record.ts";
import { playgroundsRoot } from "./playgrounds.ts";

/** The first words of what the desktop app asks the coding agent; the MCP server tells it what each means. */
export const READ_AUDIT = "Open Mic: audit my agent";
export const ASK_AUDIT = "Open Mic: a question about my agent, for its audit:";

/** The folder's name: no playground may take it. */
export const AUDIT_FOLDER = "audit";
export const auditDir = (repo: string) => join(playgroundsRoot(repo), AUDIT_FOLDER);
/** The report, from the repo's root. */
export const AUDIT_TEXT_PATH = `.open-mic/${AUDIT_FOLDER}/audit.md`;
export const auditTextFile = (repo: string) => join(auditDir(repo), "audit.md");
export const findingsFile = (repo: string) => join(auditDir(repo), "findings.json");

/** Makes the audit's folder, and brings in the report from where it was before it had one (.open-mic/audit.md). */
export function openAudit(repo: string): string {
  const old = join(playgroundsRoot(repo), "audit.md");
  mkdirSync(auditDir(repo), { recursive: true });
  if (existsSync(old) && !existsSync(auditTextFile(repo))) renameSync(old, auditTextFile(repo));
  return auditDir(repo);
}

/** The report's file, wherever it is; undefined before there is one. Changes nothing. */
export const findAuditText = (repo: string): string | undefined => [auditTextFile(repo), join(playgroundsRoot(repo), "audit.md")].find((f) => existsSync(f));

/** What the repo's agent is called: its name in the audit, or in an older report's title, else the repo's folder. */
export function agentName(repo: string): string {
  try {
    const name = readAudit(repo)?.agent.name;
    if (name) return name;
  } catch {
    // an audit that can't be read: the report's title may still say
  }
  const report = findAuditText(repo);
  const title = report && /^#\s*(?:Open Mic\s+)?audit:\s*(.+)$/im.exec(readFileSync(report, "utf8"))?.[1].trim();
  return title ? title.charAt(0).toUpperCase() + title.slice(1) : basename(resolve(repo));
}

/** The audit as data; undefined when there is none, or only an older report without one. */
export function readAudit(repo: string): AuditRecord | undefined {
  if (!existsSync(findingsFile(repo))) return undefined;
  return AuditRecord.parse(JSON.parse(readFileSync(findingsFile(repo), "utf8")));
}

function write(repo: string, audit: AuditRecord): AuditRecord {
  openAudit(repo);
  writeFileSync(findingsFile(repo), JSON.stringify(audit, null, 2) + "\n");
  return audit;
}

const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A rule reads as a heading: no full stop at its end. */
const heading = (rule: string) => rule.trim().replace(/\.$/, "");

/** `found` after `had`: a rule already there stays as it is, with its sessions; the others get the next numbers. */
function added(had: Finding[], found: NewFinding[], from: Finding["from"], at: string): Finding[] {
  const all = [...had];
  for (const f of found) if (!all.some((x) => same(x.rule, f.rule))) all.push({ ...f, rule: heading(f.rule), id: Math.max(0, ...all.map((x) => x.id)) + 1, from, added_at: at, sessions: [] });
  return all;
}

/**
 * Saves an audit. When the repo has one, what the agent is and can do is brought up to date and its findings are added
 * to: nothing found before, asked for or tested is lost.
 */
export function saveAudit(repo: string, audit: NewAudit, { from = "audit", read_at = new Date().toISOString(), version }: { from?: "website" | "audit"; read_at?: string; version?: AuditRecord["repo"] } = {}): AuditRecord {
  const had = readAudit(repo);
  const { findings, ...rest } = audit;
  // A tool that has nothing to ask about only reads, however "changes nothing" was put into words.
  const now = { ...rest, tools: rest.tools.map((t) => (t.asks === "n/a" ? { ...t, changes: "" } : t)) };
  return write(repo, { version: 1, ...(version && { repo: version }), read_at, ...now, findings: added(had?.findings ?? [], findings, from, read_at) });
}

/** Adds one finding: the answer to something the user asked the audit. Also a line at the end of the report. */
export function addFinding(repo: string, finding: NewFinding, now = new Date().toISOString()): Finding {
  const had = readAudit(repo);
  if (!had) throw new Error("this repo has no audit yet: call scan_repo first");
  const findings = added(had.findings, [finding], "asked", now);
  if (findings.length === had.findings.length) return findings.find((f) => same(f.rule, finding.rule))!;
  write(repo, { ...had, findings });
  const file = auditTextFile(repo);
  const report = existsSync(file) ? readFileSync(file, "utf8").trimEnd() : "";
  const section = "## Asked later";
  writeFileSync(file, `${report}${report.includes(section) ? "" : `\n\n${section}`}\n- **${heading(finding.rule)}.** ${finding.risk} (${finding.proof.map((p) => `\`${p.file}:${p.line}\``).join(", ")})\n`);
  return findings.at(-1)!;
}

/** Remembers that a playground tests this finding. */
export function linkSession(repo: string, id: number, playground: string): Finding {
  const had = readAudit(repo);
  const finding = had?.findings.find((f) => f.id === id);
  if (!had || !finding) throw new Error(`the audit has no finding ${id}`);
  if (finding.sessions.includes(playground)) return finding;
  const linked = { ...finding, sessions: [...finding.sessions, playground] };
  write(repo, { ...had, findings: had.findings.map((f) => (f.id === id ? linked : f)) });
  return linked;
}
