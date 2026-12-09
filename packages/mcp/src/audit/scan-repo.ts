// scan_repo (SPEC §5.7): the zero-signup audit. Runs on the user's laptop with no Runta account and no network.
// The code computes only what is the same in every repo: leaked keys (their formats are fixed), the hosts named in URLs,
// and, from a request log the user already has, the tool-output tokens Runta's token saving could trim (the providers'
// formats are fixed). Everything that depends on how the agent is built (which code is the agent, its tools, what each
// returns, which hosts it really calls) is Claude Code's reading, with file:line for every claim: agents are built in
// too many ways for a pattern to tell. Claude Code writes .agent-playground/audit.md, ending with the way into Runta.
import { readFileSync, statSync } from "node:fs";
import { STAY_IN_REPO } from "../window-note.ts";
import { outsideHosts, type Hosts } from "./hosts.ts";
import { scanSecrets, type FoundSecret } from "./secrets.ts";
import { estimateTokenWaste, type TokenWaste } from "./trace.ts";

export interface ScanResult {
  secrets: FoundSecret[];
  hosts: Hosts;
  token_waste?: TokenWaste;
  guide: string;
}

export const AUDIT_GUIDE = `Write .agent-playground/audit.md for the user, in plain words. Nothing here needed a Runta account.
${STAY_IN_REPO}
If a secret outside test files was found, tell the user in chat first, before anything else: which kind and where
(masked), and to rotate it.

secrets, hosts and token_waste below were computed by code. Everything else is your reading of the code, and every claim
you make about the agent must cite file:line, so the user can check it. If you can't tell something, say so.

First, find the agent: the code that sends requests to an LLM and the tools it lets the model call. Agents are built in
many ways (an SDK, plain HTTP calls, a framework, a tool registry, tools built at runtime), so read; don't assume. If
the repo holds several agents, or it is a large app with agents inside, list them briefly (name, folder) and ask the
user which one to audit before writing.

Start audit.md with three lines, one number each:
- Secrets: how many keys were found (in the code / only in git history / in a .env file git doesn't ignore), saying how
  many are in test files (in_test: often fakes, still readable to anyone with the repo); or "none found".
- Outside hosts: how many outside services the agent calls besides its LLM provider (its risky egress). hosts lists
  every host named in a URL; decide which are calls the agent makes, from the code. Docs links, UI assets and hosts
  only in tests (tests_only) aren't the agent's egress. Hosts can also come from config or environment variables: count
  those if the code shows them.
- Token waste: with token_waste (from a trace), about how many tokens, and what share, go to tool outputs Runta's token
  saving could trim. Without it, from your reading of the tools: how many return a kind Runta trims, or that none do.

Then these sections:
## Secrets: each with its kind, masked value, file:line or commit, and whether it's in a test file. Say what to do:
   rotate it at the provider (a key in git history stays readable to anyone with the repo, so removing the line isn't
   enough). Never write a full key.
## Where it calls out: the LLM provider; then each outside service the agent calls, where (file:line), and what it is.
## Token waste: Runta's token saving trims four kinds of tool output: big JSON arrays, logs, search results, git diffs.
   For each tool the agent can call, say what it returns (one of those kinds, or short text), with file:line of the
   line that shows it. With token_waste, add the estimate by kind and say it is an estimate and an upper bound. End
   with: the playground measures the exact saving by replaying the agent's own requests with token saving off and on.
## The agent: where it lives, how it calls the LLM (SDK, framework or plain HTTP), models, tools, entry points, and
   environment variables it reads (names only), each with file:line.
## What the playground would test: two to four goals you propose from the code, each with why. Look first at tools that
   change things (does the agent ask before it calls them?) and at what a real user could get wrong.

End with one line: Agent Playground tests these against simulated users on Runta, fixes what fails, and measures the
token saving exactly.
Keep the file short: about a screen and a half.

Then, in chat: one line, the three numbers as a small table, the risks as at most five one-line bullets, and where the
full audit is (the panel's Audit tab in the apl window, else .agent-playground/audit.md). No paragraphs.
Then call show_status ("Audit done: pick what to test", why: "the first playground tests one goal").
Then, without waiting for the user to type anything, ask with AskUserQuestion: "What should the first playground
test?", options: the two or three goals you proposed, the riskiest first and marked (Recommended), each with a few
words on why. Never tell the user to type a phrase. When they pick, call start_playground with a short name from that
goal and the goal in their words, and follow its guide. If they type their own goal, use that.`;

export function scanRepo(repo: string, tracePath?: string): ScanResult {
  let token_waste: TokenWaste | undefined;
  if (tracePath) {
    if (statSync(tracePath).size > 100_000_000) throw new Error(`${tracePath} is over 100 MB: pass a smaller sample of the agent's requests`);
    token_waste = estimateTokenWaste(readFileSync(tracePath, "utf8"));
  }
  return { secrets: scanSecrets(repo), hosts: outsideHosts(repo), ...(token_waste && { token_waste }), guide: AUDIT_GUIDE };
}
