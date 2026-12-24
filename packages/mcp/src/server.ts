#!/usr/bin/env -S npx tsx
// open-mic MCP server (stdio). Claude Code reasons; these tools do the
// deterministic work and enforce the invariants (SPEC §3, §5.1).
import { inWindow, MESSAGE_STYLE, WINDOW_NOTE } from "./window-note.ts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { playgroundArgs, playgroundOf, repoArg, text } from "./args.ts";
import { scanRepo } from "./audit/scan-repo.ts";
import { ASK_AUDIT, PICK_UP_AUDIT, READ_AUDIT } from "@open-mic/core";
import { checkPlan } from "./check-plan.ts";
import { registerAgentComputerTools } from "./agent-computer-tools.ts";
import { registerAuditTools } from "./audit-tools.ts";
import { registerPlaygroundTools } from "./playground-tools.ts";
import { registerRoundTools } from "./round-tools.ts";

const server = new McpServer(
  { name: "open-mic", version: "0.0.1" },
  {
    instructions: [
      "Open Mic tests the user's agent against simulated users on Runta, then you fix what fails, round after round.",
      'When the user says "open mic" (for example "test my agent with open mic: it must never change the wrong booking"), call start_playground first and follow the guide it returns.',
      "A repo can have several playgrounds, one per goal; pass playground to the tools when there is more than one.",
      'When the user asks to audit their agent (for example "audit my agent with open mic"), call scan_repo and follow its guide: it needs no Runta account. If they have a trace or a log of the agent\'s LLM requests, pass its path as trace_path (save a pasted one to a file first).',
      `"${READ_AUDIT}" means exactly that: call scan_repo and follow its guide. A message that starts "${ASK_AUDIT}" is about the audit in .open-mic/audit: answer it from the code in a few plain sentences, and call add_finding if it turned up something worth testing. So are the messages after it, until they ask to test something. "${PICK_UP_AUDIT}" means the user just came from open-mic.dev, where this agent was audited; the result is already saved in .open-mic/audit (audit.md to read, findings.json as data). Read audit.md and don't call scan_repo: say in three or four short, plain sentences what the agent is, how many things the website found worth testing, and which one you would test first and why. Then: they can tick what to test on the right, or ask you about anything else. Messages after it are questions about the audit. "Open Mic: test findings 1, 3 of the audit. Cost round: no." means one start_playground with findings [1, 3], cost_round false, and a short name for them together; "Open Mic: make my agent cost less, from the audit." means start_playground with no findings, cost_round true and a name like lower-cost.`,
      "The agent runs on a separate, locked-down Runta computer (the agent computer); its LLM key never goes inside it.",
      MESSAGE_STYLE,
      inWindow()
        ? `Never ask for or accept API keys or tokens in chat. ${WINDOW_NOTE}`
        : "Never ask for or accept API keys or tokens in chat: the user runs `open-mic login` and, in the repo, `open-mic keys` in their own terminal.",
      "When the user opens Open Mic (\"Start Open Mic\", the window's first message) or asks how to start, call welcome first. Read only inside the user's repo and its own environment; never search the whole disk or home folder (macOS then asks the user for access to Documents, Photos and more). Call show_status at the start of every step. On the laptop: audit (scan_repo), plan (start_playground, check_plan), then on start check_key → setup_playground_computer, and the work moves there. On the playground computer: setup_agent_computer → try_pair (scripted lines) → run_pair (one pair with the simulated user and judge) → rounds.",
      "On the playground computer, call rounds_guide first: talk to the user, get their yes, then run the rounds on your own.",
      "Rounds: start_round → round_status until done → get_result for failures → fix (agent-blamed failures in the agent's code, the others in the plan) → commit_round → next round. write_report at the end. shutdown_computers deletes the agent computer.",
    ].join(" "),
  },
);

server.registerTool(
  "check_plan",
  {
    title: "Check the playground plan",
    description:
      "Validate the playground's plan (.open-mic/<playground>/plan.yaml) and open-mic.yaml and cross-check them (ids, goals, service briefs vs configured services, priced models). Returns problems (which block a run), warnings, the core pairs the seed picks, and how many pairs are possible.",
    inputSchema: playgroundArgs,
  },
  async (args) => {
    try {
      const result = await checkPlan(playgroundOf(args));
      return text(result, !result.ok);
    } catch (err) {
      return text({ ok: false, error: (err as Error).message }, true);
    }
  },
);

server.registerTool(
  "scan_repo",
  {
    title: "Audit the agent (no account needed)",
    description:
      "The zero-signup audit. Computes what is the same in every repo: leaked keys in the code and git history (masked; test files marked), every host the code names in a URL, and, from a trace or log of the agent's LLM requests if there is one, the tool-output tokens Runta's token saving could trim. You then find the agent, its tools and what each returns by reading the code (agents are built in many ways), citing file:line for every claim. Needs no Runta account and no network. Returns the facts and the guide for writing .open-mic/audit.md.",
    inputSchema: {
      ...repoArg,
      trace_path: z.string().optional().describe("A file with the agent's LLM requests: JSON or JSON Lines (OpenAI Responses, Chat Completions or Anthropic Messages), or a log with them"),
    },
  },
  async ({ repo, trace_path }) => {
    try {
      return text(scanRepo(repo ?? process.cwd(), trace_path));
    } catch (err) {
      return text({ ok: false, error: (err as Error).message }, true);
    }
  },
);

registerAuditTools(server);
registerPlaygroundTools(server);
registerAgentComputerTools(server);
registerRoundTools(server);

await server.connect(new StdioServerTransport());
