#!/usr/bin/env -S npx tsx
// agent-playground MCP server (stdio). Claude Code reasons; these tools do the
// deterministic work and enforce the invariants (SPEC §3, §5.1).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { playgroundArgs, playgroundOf, text } from "./args.ts";
import { checkPlan } from "./check-plan.ts";
import { registerAgentComputerTools } from "./agent-computer-tools.ts";
import { PLANNING_GUIDE } from "./planning-guide.ts";
import { registerRoundTools } from "./round-tools.ts";

const server = new McpServer(
  { name: "agent-playground", version: "0.0.1" },
  {
    instructions: [
      "Agent Playground tests the user's agent against simulated users on Runta.",
      "The agent runs on a separate, locked-down Runta computer (the agent computer); its LLM key never goes inside it.",
      "Never ask for or accept API keys or tokens in chat: the user runs `apl login` and `apl key set <provider>` in their own terminal.",
      "Start with the `start` prompt (/mcp__agent-playground__start): it walks through reading the agent, writing agent-playground.yaml, the adapter and the plan, grounded in the agent's own data.",
      "Order: check_plan → check_key → setup_agent_computer → try_pair (scripted lines) → run_pair (one pair with the simulated user and judge).",
      "Rounds: start_round → round_status until done → get_result for failures → fix (agent-blamed failures in the agent's code, the others in the plan) → commit_round → next round. write_report at the end. shutdown_computers deletes the agent computer.",
    ].join(" "),
  },
);

server.registerTool(
  "check_plan",
  {
    title: "Check the playground plan",
    description:
      "Validate the playground's plan (.agent-playground/<playground>/plan.yaml) and agent-playground.yaml and cross-check them (ids, goals, service briefs vs configured services, priced models). Returns problems (which block a run), warnings, the core pairs the seed picks, and how many pairs are possible.",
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

registerAgentComputerTools(server);
registerRoundTools(server);

server.registerPrompt(
  "start",
  {
    title: "Set up Agent Playground for this agent",
    description: "Read the agent, write agent-playground.yaml, the adapter and the plan, check it, and run a first pair",
    argsSchema: { goal: z.string().optional().describe("What the user wants to be sure of, in plain words") },
  },
  ({ goal }) => ({
    messages: [{ role: "user", content: { type: "text", text: `${PLANNING_GUIDE}${goal ? `\n\nThe user's goal: ${goal}` : ""}` } }],
  }),
);

await server.connect(new StdioServerTransport());
