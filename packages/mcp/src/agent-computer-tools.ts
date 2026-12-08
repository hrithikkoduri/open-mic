// MCP tools for the agent computer (SPEC §5.1): check_key, setup_agent_computer, try_pair, run_pair, shutdown_computers.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  account,
  agentComputerName,
  BeforePairFailure,
  SetupFailure,
  buildHarnessBundle,
  findAgentComputer,
  harnessLink,
  keyStatus,
  providersFor,
  readAgentConfig,
  readPlan,
  readPrices,
  setupForRepo,
  shutdownAgentComputer,
  tryPair,
} from "@agent-playground/runta";
import { runPair } from "@agent-playground/runner";
import { z } from "zod";

const repoArg = { repo: z.string().describe("Absolute path to the agent's repo root (defaults to the current folder)").optional() };
const text = (value: unknown, isError = false) => ({ content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], isError });
const safely =
  <A>(run: (args: A) => Promise<ReturnType<typeof text>>) =>
  async (args: A) => {
    try {
      return await run(args);
    } catch (err) {
      // Failures come back with what Claude Code needs to fix them and try again (SPEC §5.1: self-healing loop).
      if (err instanceof SetupFailure)
        return text(
          {
            ok: false,
            stage: "setup",
            failed_step: err.failed_step,
            error: err.error,
            completed_steps: err.completed_steps,
            next: "Fix the cause (agent-playground.yaml, the adapter, or the agent's code), then run setup_agent_computer again; it is safe to repeat.",
          },
          true,
        );
      if (err instanceof BeforePairFailure)
        return text(
          { ok: false, stage: "before_pair", error: err.message, next: "The agent's services couldn't be brought back or prepared. Fix the cause, then run setup_agent_computer again." },
          true,
        );
      return text({ ok: false, error: (err as Error).message }, true);
    }
  };

export function registerAgentComputerTools(server: McpServer) {
  server.registerTool(
    "check_key",
    {
      title: "Check LLM keys",
      description:
        "Says which LLM keys this agent needs and whether each is stored in the user's Runta account. Keys are added by the user in their own terminal with `apl key set <provider>`, never through chat.",
      inputSchema: repoArg,
    },
    safely(async ({ repo }) => {
      const dir = repo ?? process.cwd();
      const status = await keyStatus(account(), providersFor(readAgentConfig(dir)));
      const missing = Object.entries(status)
        .filter(([, id]) => !id)
        .map(([p]) => p);
      return text({
        keys: Object.fromEntries(Object.entries(status).map(([p, id]) => [p, id ? "stored" : "missing"])),
        next: missing.length ? missing.map((p) => `ask the user to run: apl key set ${p}`) : "all keys stored",
      });
    }),
  );

  server.registerTool(
    "setup_agent_computer",
    {
      title: "Set up the agent computer",
      description:
        "Creates (or reuses) the agent's agent computer on Runta, uploads the repo, runs its setup and start processes, starts the harness and fake service, and locks the network to the LLM hosts with the real key swapped in at Runta's gateway. Safe to run twice. Takes about a minute plus the agent's own setup.",
      inputSchema: repoArg,
    },
    safely(async ({ repo }) => {
      const dir = repo ?? process.cwd();
      const result = await setupForRepo(account(), dir, await buildHarnessBundle());
      return text({ agent_computer: agentComputerName(dir), runtime_id: result.runtime_id, steps_seconds: Object.fromEntries(result.steps.map((s) => [s.step, s.seconds])) });
    }),
  );

  server.registerTool(
    "try_pair",
    {
      title: "Try one conversation",
      description:
        "Runs one conversation with the agent on its agent computer, sending the given user lines in order. Returns the transcript, the agent's calls to outside services (answered by the fake service), and the agent's tokens and cost from Runta. Use it to check the adapter and service briefs before running rounds.",
      inputSchema: {
        ...repoArg,
        task_id: z.string().describe("A task id from the plan (sets the fake service's facts)"),
        lines: z.array(z.string()).min(1).describe("What the user says, one entry per turn"),
        timeout_s: z.number().positive().max(1800).optional().describe("Per-turn limit for the agent's reply (default 120)"),
      },
    },
    safely(async ({ repo, task_id, lines, timeout_s }) => text(await tryPair(account(), repo ?? process.cwd(), { task_id, lines, timeout_s }))),
  );

  server.registerTool(
    "run_pair",
    {
      title: "Run one pair",
      description:
        "Runs one pair from the plan on the agent computer: the simulated user (playing the persona, wanting the task) talks with the agent until it is satisfied, gives up, the agent says it is done, or a limit is hit; then the judge grades it against the task's success criteria and blames any failure on the agent, the simulated user, the fake service or the harness. Returns the transcript, the verdict, and the tokens and cost of the agent, the fake service, the simulated user and the judge, counted by our proxy.",
      inputSchema: {
        ...repoArg,
        task_id: z.string().describe("A task id from the plan"),
        persona_id: z.string().describe("A persona id from the plan"),
        max_turns: z.number().int().positive().max(40).optional().describe("Simulated-user turns before stopping (default 12)"),
      },
    },
    safely(async ({ repo, task_id, persona_id, max_turns }) => {
      const dir = repo ?? process.cwd();
      const rt = await findAgentComputer(account(), dir);
      if (!rt) return text("no agent computer for this repo: run setup_agent_computer first", true);
      return text(await runPair(harnessLink(rt, readAgentConfig(dir)), readPlan(dir), { task_id, persona_id, kind: "core" }, readPrices(dir), { max_turns }));
    }),
  );

  server.registerTool(
    "shutdown_computers",
    {
      title: "Shut down the computers",
      description: "Deletes the agent's agent computer on Runta. Recorded fake-service replies stay in the repo.",
      inputSchema: repoArg,
    },
    safely(async ({ repo }) => {
      const dir = repo ?? process.cwd();
      const acct = account();
      const id = (await findAgentComputer(acct, dir))?.id;
      return text(id ? `deleted agent computer ${agentComputerName(dir)} (${await shutdownAgentComputer(acct, dir)})` : "no agent computer to delete");
    }),
  );
}
