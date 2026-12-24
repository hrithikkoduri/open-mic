// The audit of the repo's agent: one for the repo, kept and added to. Each thing it found can be tested by a session
// (a playground), and remembers which ones did.
//   .open-mic/audit/audit.md        the report, to read
//   .open-mic/audit/findings.json   the same, as data: what the agent is and can do, and the findings (AuditRecord)
// The website's audit (site/audit) hands over the same AuditRecord, so an audit begun there goes on here.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { playgroundsRoot } from "./playgrounds.ts";

export const Proof = z.strictObject({ file: z.string().min(1), line: z.number().int().positive() });

export const NewFinding = z.strictObject({
  /** What must always hold, in plain words: "It only removes the alert you meant". */
  rule: z.string().min(3).max(160),
  /** Why this agent might break it, in a sentence or two. */
  risk: z.string().min(3).max(400),
  proof: z.array(Proof).min(1),
  /** What the user asked that led to it, when they did. */
  question: z.string().optional(),
});
export const Finding = NewFinding.extend({
  id: z.number().int().positive(),
  /** Where it came from: the website's audit, the audit here, or a question the user asked it later. */
  from: z.enum(["website", "audit", "asked"]),
  added_at: z.string(),
  /** Playgrounds that tested it, oldest first. */
  sessions: z.array(z.string()).default([]),
});

const facts = {
  agent: z.strictObject({ name: z.string().min(1), about: z.string().min(1) }),
  /** How many keys were found in the code or its history. */
  keys: z.number().int().min(0),
  outside: z.array(z.strictObject({ name: z.string(), what: z.string(), proof: Proof })),
  wastes: z.array(z.strictObject({ what: z.string(), why: z.string(), proof: Proof })),
  /** Everything the model can call. `changes`: what it changes that outlasts the reply; empty when it only reads. */
  tools: z.array(z.strictObject({ name: z.string(), does: z.string(), changes: z.string(), asks: z.enum(["yes", "no", "sometimes", "n/a"]), proof: Proof.optional() })),
};
/** An audit as it is handed in: by Claude Code or Codex here (save_audit), or by the website. */
export const NewAudit = z.strictObject({ ...facts, findings: z.array(NewFinding).min(1) });
export const AuditRecord = z.strictObject({
  version: z.literal(1),
  /** The version of the code it read: a GitHub repo and commit, when it has them. */
  repo: z.strictObject({ slug: z.string(), sha: z.string() }).optional(),
  read_at: z.string(),
  ...facts,
  findings: z.array(Finding),
});

export type Proof = z.infer<typeof Proof>;
export type NewFinding = z.infer<typeof NewFinding>;
export type Finding = z.infer<typeof Finding>;
export type NewAudit = z.infer<typeof NewAudit>;
export type AuditRecord = z.infer<typeof AuditRecord>;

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

/** `found` after `had`: a rule already there stays as it is, with its sessions; the others get the next numbers. */
function added(had: Finding[], found: NewFinding[], from: Finding["from"], at: string): Finding[] {
  const all = [...had];
  for (const f of found) if (!all.some((x) => same(x.rule, f.rule))) all.push({ ...f, id: Math.max(0, ...all.map((x) => x.id)) + 1, from, added_at: at, sessions: [] });
  return all;
}

/**
 * Saves an audit. When the repo has one, what the agent is and can do is brought up to date and its findings are added
 * to: nothing found before, asked for or tested is lost.
 */
export function saveAudit(repo: string, audit: NewAudit, { from = "audit", read_at = new Date().toISOString(), version }: { from?: "website" | "audit"; read_at?: string; version?: AuditRecord["repo"] } = {}): AuditRecord {
  const had = readAudit(repo);
  const { findings, ...now } = audit;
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
  const heading = "## Asked later";
  writeFileSync(file, `${report}${report.includes(heading) ? "" : `\n\n${heading}`}\n- **${finding.rule}** ${finding.risk} (${finding.proof.map((p) => `\`${p.file}:${p.line}\``).join(", ")})\n`);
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
