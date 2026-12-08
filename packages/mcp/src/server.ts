#!/usr/bin/env -S npx tsx
// agent-playground MCP server (stdio). Claude Code reasons; these tools do the
// deterministic work and enforce the invariants (SPEC §3, §5.1).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { checkPlan } from "./check-plan.ts";
import { registerAgentComputerTools } from "./agent-computer-tools.ts";

const server = new McpServer(
  { name: "agent-playground", version: "0.0.1" },
  {
    instructions: [
      "Agent Playground tests the user's agent against simulated users on Runta.",
      "The agent runs on a separate, locked-down Runta computer (the agent computer); its LLM key never goes inside it.",
      "Never ask for or accept API keys or tokens in chat: the user runs `apl login` and `apl key set <provider>` in their own terminal.",
      "Order: check_plan → check_key → setup_agent_computer → try_pair (scripted lines) → run_pair (simulated user and judge). shutdown_computers deletes the agent computer.",
    ].join(" "),
  },
);

server.registerTool(
  "check_plan",
  {
    title: "Check the playground plan",
    description: "Validate .agent-playground/plan.yaml and agent-playground.yaml in the repo. Returns every problem found, or ok.",
    inputSchema: { repo: z.string().describe("Absolute path to the user's repo root").optional() },
  },
  async ({ repo }) => {
    const result = await checkPlan(repo ?? process.cwd());
    const text = result.ok ? "ok: plan and config are valid" : result.problems.join("\n");
    return { content: [{ type: "text", text }], isError: !result.ok };
  },
);

registerAgentComputerTools(server);

await server.connect(new StdioServerTransport());
