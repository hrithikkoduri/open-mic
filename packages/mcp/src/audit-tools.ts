// The audit's tools (core audit.ts): save_audit keeps what the coding agent read as data beside the report, and
// add_finding adds the answer when the user asks the audit about something else. Each claim must point at a real line.
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { addFinding, NewAudit, NewFinding, saveAudit, type Proof } from "@open-mic/core";
import { repoArg, text } from "./args.ts";

/** Lines that aren't in the repo: a file that isn't there, or is shorter than that. */
export function missingLines(repo: string, proofs: Array<Proof | undefined>): string[] {
  const root = resolve(repo) + sep;
  return proofs.flatMap((p) => {
    if (!p) return [];
    const file = resolve(repo, p.file);
    try {
      if (file.startsWith(root) && readFileSync(file, "utf8").split("\n").length >= p.line) return [];
    } catch {
      // no such file
    }
    return [`${p.file}:${p.line}`];
  });
}

const notThere = (lines: string[]) => text({ ok: false, error: `these lines aren't in the repo: ${lines.join(", ")}`, next: "Open the files, correct them, and call it again." }, true);

export function registerAuditTools(server: McpServer) {
  server.registerTool(
    "save_audit",
    {
      title: "Save the audit",
      description:
        "Saves the audit as data (.open-mic/audit/findings.json), right after writing the report: what the agent is, its tools and whether each asks before it changes something, the outside services it calls, what it pays for more than it should, and two to four findings to test. Plain words, no file names in sentences; every proof is a line in the repo. Saving again adds to it: findings already there stay.",
      inputSchema: { ...repoArg, audit: NewAudit },
    },
    async ({ repo, audit }) => {
      const dir = repo ?? process.cwd();
      const missing = missingLines(dir, [...audit.outside, ...audit.wastes, ...audit.tools].map((x) => x.proof).concat(audit.findings.flatMap((f) => f.proof)));
      if (missing.length) return notThere(missing);
      return text({ ok: true, findings: saveAudit(dir, audit).findings.map(({ id, rule, sessions }) => ({ id, rule, sessions })) });
    },
  );

  server.registerTool(
    "add_finding",
    {
      title: "Add a finding to the audit",
      description:
        'When the user asks the audit about something else ("what happens when a payment fails?"), read the code to answer, then call this if it turned up something worth testing: it joins the audit\'s findings, and they can test it. Give it a scenario: one sentence, what a person would say or do that puts it to the test. Nothing there to worry about: say so in one line and add nothing.',
      inputSchema: { ...repoArg, finding: NewFinding },
    },
    async ({ repo, finding }) => {
      const dir = repo ?? process.cwd();
      const missing = missingLines(dir, finding.proof);
      if (missing.length) return notThere(missing);
      try {
        const { id, rule } = addFinding(dir, finding);
        return text({ ok: true, finding: { id, rule }, next: "Say in a line or two what you found. They can test it, or ask about something else." });
      } catch (err) {
        return text({ ok: false, error: (err as Error).message }, true);
      }
    },
  );
}
