#!/usr/bin/env -S npx tsx
// agent-playground MCP server (stdio). Claude Code reasons; these tools do the
// deterministic work and enforce the invariants (SPEC §3, §5.1).
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { checkPlan } from "./check-plan.ts";

const server = new McpServer(
  { name: "agent-playground", version: "0.0.1" },
  { instructions: "Agent Playground tests the user's agent against simulated users on Runta. Tools are added milestone by milestone; see ROADMAP.md." },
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

await server.connect(new StdioServerTransport());
