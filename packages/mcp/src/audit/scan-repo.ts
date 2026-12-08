// scan_repo (SPEC §5.7): the zero-signup audit. Runs on the user's laptop with no Runta account and no network: leaked
// secrets, risky egress, and token waste: which tools return output Runta's token saving trims (from their code), and,
// from a trace or request log the user already has, about how many tokens that is. Claude Code turns the facts into .agent-playground/audit.md, ending with what the playground
// would test: the way into Runta.
import { readFileSync, statSync } from "node:fs";
import { codeFacts, type CodeFacts } from "./code-facts.ts";
import { scanSecrets, type FoundSecret } from "./secrets.ts";
import { toolOutputs, type ToolOutput } from "./tool-outputs.ts";
import { estimateTokenWaste, type TokenWaste } from "./trace.ts";

export interface ScanResult {
  secrets: FoundSecret[];
  code: CodeFacts;
  /** What each tool returns, from its code: one of the kinds Runta trims, short text, or unknown. */
  tool_outputs: ToolOutput[];
  token_waste?: TokenWaste;
  guide: string;
}

export const AUDIT_GUIDE = `Write .agent-playground/audit.md for the user, in plain words. Nothing here needed a Runta account.
If any secret was found, tell the user in chat first, before anything else: which kind and where (masked), and to rotate it.

Start with three lines, one number each:
- Secrets: how many keys were found (in the code / only in git history / in a .env file git doesn't ignore), or "none found".
- Outside hosts: how many hosts the code calls besides its LLM provider (the agent's risky egress).
- Token waste: with a trace, about how many tokens, and what share, go to tool outputs Runta's token saving could trim.
  Without one, from tool_outputs: how many of the agent's tools return a kind Runta trims (name them), or that none do
  (they return short text), so expect little saving.

Then these sections:
## Secrets: each with its kind, masked value, and file:line or commit. Say what to do: rotate it at the provider (a key
   in git history stays readable to anyone with the repo, so removing the line isn't enough). Never write a full key.
## Where it calls out: the LLM hosts; then each other host, which files name it, and what it is (read the code).
## Token waste: Runta's token saving trims four kinds of tool output: big JSON arrays, logs, search results, git diffs.
   From tool_outputs, list each tool whose output is one of them (kind, file:line, the line that shows it), then say
   the others return short text; for an "unknown" one, read its code and say what it returns. With a trace, add the
   estimate by kind, and say it is an estimate and an upper bound. Either way, end with: the playground measures the
   exact saving by replaying the agent's own requests with token saving off and on.
## The agent: SDKs, models, tools, entry points, environment variables it reads (names only).
## What the playground would test: two to four goals you propose from the code, each with why. Look first at tools that
   change things (does the agent ask before it calls them?) and at what a real user could get wrong.

End with one line: Agent Playground tests these against simulated users on Runta, fixes what fails, and measures the
token saving exactly. Say "test my agent in agent playground" to start (it needs a free Runta account).
Keep the file short: about a screen and a half.`;

export function scanRepo(repo: string, tracePath?: string): ScanResult {
  let token_waste: TokenWaste | undefined;
  if (tracePath) {
    if (statSync(tracePath).size > 100_000_000) throw new Error(`${tracePath} is over 100 MB: pass a smaller sample of the agent's requests`);
    token_waste = estimateTokenWaste(readFileSync(tracePath, "utf8"));
  }
  const code = codeFacts(repo);
  return { secrets: scanSecrets(repo), code, tool_outputs: toolOutputs(repo, code.tools), ...(token_waste && { token_waste }), guide: AUDIT_GUIDE };
}
