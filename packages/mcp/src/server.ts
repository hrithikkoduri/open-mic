#!/usr/bin/env -S npx tsx
// agent-playground MCP server (stdio). Claude Code reasons; these tools do the
// deterministic work and enforce the invariants (SPEC §3, §5.1).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { playgroundArgs, playgroundOf, text } from "./args.ts";
import { checkPlan } from "./check-plan.ts";
import { registerAgentComputerTools } from "./agent-computer-tools.ts";
import { registerPlaygroundTools } from "./playground-tools.ts";
import { registerRoundTools } from "./round-tools.ts";

const server = new McpServer(
  { name: "agent-playground", version: "0.0.1" },
  {
    instructions: [
      "Agent Playground tests the user's agent against simulated users on Runta, then you fix what fails, round after round.",
      'When the user says "agent playground" (for example "test my agent in agent playground: it must never change the wrong booking"), call start_playground first and follow the guide it returns.',
      "A repo can have several playgrounds, one per goal; pass playground to the tools when there is more than one.",
      "The agent runs on a separate, locked-down Runta computer (the agent computer); its LLM key never goes inside it.",
      "Never ask for or accept API keys or tokens in chat: the user runs `apl login` and `apl key set <provider>` in their own terminal.",
      "Order: check_plan → check_key → setup_agent_computer → try_pair (scripted lines) → run_pair (one pair with the simulated user and judge).",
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

registerPlaygroundTools(server);
registerAgentComputerTools(server);
registerRoundTools(server);

await server.connect(new StdioServerTransport());
