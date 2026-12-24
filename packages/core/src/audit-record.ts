// An audit as data (audit.ts keeps it). Apart from the files, so the desktop app and the website can use the same shape.
import { z } from "zod";

export const Proof = z.strictObject({ file: z.string().min(1), line: z.number().int().positive() });

export const NewFinding = z.strictObject({
  /** What must always hold, in plain words: "It only removes the alert you meant". */
  rule: z.string().min(3).max(160),
  /** Why this agent might break it, in a sentence or two. */
  risk: z.string().min(3).max(400),
  /** What a simulated user would say or do to put the rule to the test, in a sentence. Older audits have none. */
  scenario: z.string().min(3).max(300).optional(),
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

/** What the user ticked on the audit's page, to test together. */
export const Picked = z.strictObject({
  findings: z.array(z.number().int().positive()),
  /** Also cut what it pays for again and again, in a last round. */
  cheaper: z.boolean(),
});
export type Picked = z.infer<typeof Picked>;

/** An audit as open-mic.dev hands it over (site/audit/record.mjs): always of a public repo, at one version of its code. */
export const WebsiteAudit = NewAudit.extend({ version: z.literal(1), repo: z.strictObject({ slug: z.string(), sha: z.string() }), read_at: z.string() });

export type WebsiteAudit = z.infer<typeof WebsiteAudit>;
export type Proof = z.infer<typeof Proof>;
export type NewFinding = z.infer<typeof NewFinding>;
export type Finding = z.infer<typeof Finding>;
export type NewAudit = z.infer<typeof NewAudit>;
export type AuditRecord = z.infer<typeof AuditRecord>;
