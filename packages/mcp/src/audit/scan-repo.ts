// scan_repo (SPEC §5.7): the zero-signup audit. Runs on the user's laptop with no Runta account and no network.
// The code computes only what is the same in every repo: leaked keys (their formats are fixed), the hosts named in URLs,
// and, from a request log the user already has, the tool-output tokens Runta's token saving could trim (the providers'
// formats are fixed). Everything that depends on how the agent is built (which code is the agent, its tools, what each
// returns, which hosts it really calls) is Claude Code's reading, with file:line for every claim: agents are built in
// too many ways for a pattern to tell. Claude Code writes the report, ending with the way into Runta, and
// saves it as data (save_audit).
import { readFileSync, statSync } from "node:fs";
import { AUDIT_TEXT_PATH, openAudit } from "@open-mic/core";
import { inApp, STAY_IN_REPO } from "../window-note.ts";
import { outsideHosts, type Hosts } from "./hosts.ts";
import { wholeHistory } from "@open-mic/core";
import { scanSecrets, type FoundSecret } from "./secrets.ts";
import { estimateTokenWaste, type TokenWaste } from "./trace.ts";

export interface ScanResult {
  secrets: FoundSecret[];
  /** Set when only part of the history could be searched. */
  secrets_note?: string;
  hosts: Hosts;
  token_waste?: TokenWaste;
  guide: string;
}

const AUDIT_GUIDE = `Write ${AUDIT_TEXT_PATH} for the user, in plain words. Nothing here needed a Runta account.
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
- Token waste: from your reading of the code, what the agent is likely to pay for again and again (see the section
  below); with token_waste (from a trace), also about how many tokens, and what share, go to big tool outputs.

Then these sections:
## Secrets: each with its kind, masked value, file:line or commit, and whether it's in a test file. Say what to do:
   rotate it at the provider (a key in git history stays readable to anyone with the repo, so removing the line isn't
   enough). Never write a full key.
## Where it calls out: the LLM provider; then each outside service the agent calls, where (file:line), and what it is.
## Token waste: what the code shows, each with file:line, and "not found" where you looked and saw nothing.
   - Caching: on Anthropic, is anything marked for caching (cache_control, or the framework's option for it)? On any
     provider, do the instructions and the tool list come first and stay identical from call to call?
   - Something that changes inside the instructions: a clock, a date, a counter, the user's own data in the middle.
   - Big tool outputs: for each tool, what it returns (a big JSON array, logs, search results, a diff, or short text).
     With token_waste, add the estimate by kind and say it is an estimate and an upper bound.
   - How many tools are described to the model on every call.
   Say these are readings of the code. End with: with "optimize token economics" on in the plan, Open Mic measures
   what the agent really sends, makes a conversation cost less after the behaviour fixes, and shows what one
   conversation costs before and after.
## The agent: where it lives, how it calls the LLM (SDK, framework or plain HTTP), models, tools, entry points, and
   environment variables it reads (names only), each with file:line.
## What the playground would test: two to four goals you propose from the code, each with why. Look first at tools that
   change things (does the agent ask before it calls them?) and at what a real user could get wrong.

End with one line: Open Mic tests these against simulated users on Runta, fixes what fails, then cuts the token
waste and shows what a conversation costs before and after.
Keep the file short: about a screen and a half.

Then call save_audit with the same as data. Its findings are the goals you proposed: each a rule in the plain words of
this agent ("It only removes the alert you meant"), the risk (what you found in the code), the scenario (one sentence: what
a person would say or do that puts the rule to the test, like "Someone with two alerts says: remove my alert."), and its lines. Look first at tools that change things
without asking, then at failures nobody is told about, then at requests a person could leave vague. A rule is behaviour a
simulated user can check by talking to it, not a bug report. Write every field for someone new to this agent: everyday
words, short sentences, no jargon, no tool or file names in sentences ("Removing an alert never asks which one", not
"cron.remove lacks a confirmation gate").`;

/** How it ends in Claude Code or the terminal window: what was found, then what to test. */
const END_IN_CHAT = `Then, in chat: one line, the three numbers as a small table, the risks as at most five one-line bullets, and where the
full audit is (the panel's Audit tab in the open-mic window, else ${AUDIT_TEXT_PATH}). No paragraphs.
Then call show_status ("Audit done: pick what to test", why: "the first playground tests one goal").
Then, without waiting for the user to type anything, ask with AskUserQuestion: "What should the first playground
test?", options: the two or three goals you proposed, the riskiest first and marked (Recommended), each with a few
words on why, and last "Ask about something else". Never tell the user to type a phrase. When they pick, call
start_playground with that finding's number and a short name from it, and follow its guide. If they type their own goal,
use that. If they ask about something else in their agent, answer it from the code; call add_finding if it is worth
testing; then ask again. The audit is theirs to keep asking, now or weeks later.`;

/** How it ends in the desktop app, which shows the audit itself, each finding with a button that tests it. */
const END_IN_APP = `The app shows the audit beside you, and a button on each finding starts its test. So end with one short sentence in chat
saying it is done. Don't list the findings, ask what to test, or start a playground.`;

export const auditGuide = (app = inApp()) => `${AUDIT_GUIDE}\n\n${app ? END_IN_APP : END_IN_CHAT}`;

export function scanRepo(repo: string, tracePath?: string): ScanResult {
  let token_waste: TokenWaste | undefined;
  if (tracePath) {
    if (statSync(tracePath).size > 100_000_000) throw new Error(`${tracePath} is over 100 MB: pass a smaller sample of the agent's requests`);
    token_waste = estimateTokenWaste(readFileSync(tracePath, "utf8"));
  }
  openAudit(repo);
  const whole = wholeHistory(repo);
  return {
    secrets: scanSecrets(repo),
    ...(!whole && { secrets_note: "The repo's older commits aren't on this computer, so only the code and the commits here were searched. Say so." }),
    hosts: outsideHosts(repo),
    ...(token_waste && { token_waste }),
    guide: auditGuide(),
  };
}
