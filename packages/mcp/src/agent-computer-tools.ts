// MCP tools for the agent computer (SPEC §5.1): check_key, setup_agent_computer, try_pair, run_pair, shutdown_computers.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  account,
  agentComputerName,
  BeforePairFailure,
  SetupFailure,
  buildHarnessBundle,
  agentComputerReady,
  findAgentComputer,
  harnessLink,
  keyStatus,
  playersOf,
  endpointsFor,
  readAgentConfig,
  readPlan,
  readPrices,
  setupForPlayground,
  shutdownAgentComputer,
  tryPair,
} from "@open-mic/runta";
import { hostOf, SANDBOX_KEY, stepLogger } from "@open-mic/core";
import { runPair } from "@open-mic/runner";
import { z } from "zod";
import { playgroundArgs, playgroundOf, repoArg, text } from "./args.ts";
import { askToRun } from "./window-note.ts";
import { roundsAllowedHere } from "./round-tools.ts";
import { setupWords } from "./setup-words.ts";
/** Installing and testing the agent happen on the playground computer, never the laptop (SPEC §2). */
const laptopRefusal = () =>
  text(
    {
      ok: false,
      error: "installing and testing the agent happen on the playground computer, so they keep going when the laptop sleeps; this is the laptop",
      next: "Run setup_playground_computer (after check_key); the work moves there.",
    },
    true,
  );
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
            next: "Fix the cause (open-mic.yaml, the adapter, or the agent's code), then run setup_agent_computer again; it is safe to repeat.",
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
        "Says which LLM endpoints this playground needs keys for (open-mic.yaml's llm: the agent's own; you play the simulated users, the judge and the services, so they need none) and whether each key is stored in the user's Runta account. The user adds them in their own terminal with `open-mic keys`, run in the repo, which checks each key and model with its endpoint; never through chat.",
      inputSchema: playgroundArgs,
    },
    safely(async (args) => {
      let pg;
      try {
        pg = playgroundOf(args);
      } catch {
        pg = undefined; // no playground yet: the default endpoint for the playground's own models
      }
      const config = readAgentConfig(pg?.repo ?? args.repo ?? process.cwd());
      const endpoints = endpointsFor(config, pg);
      // An outside sandbox provider's key is the user's to store; Runta sandboxes use the Runta token setup stores.
      const sandboxKeys = config.sandbox.mode === "external" ? [SANDBOX_KEY] : [];
      const status = await keyStatus(account(), [...endpoints.map((e) => e.name), ...sandboxKeys]);
      const missing = [...endpoints.map((e) => e.name), ...sandboxKeys].filter((n) => !status[n]);
      return text({
        keys: Object.fromEntries([
          ...endpoints.map((e) => [e.name, { kind: e.kind, host: hostOf(e), key: status[e.name] ? "stored" : "missing" }]),
          ...(config.sandbox.mode === "external" ? [[SANDBOX_KEY, { kind: "sandbox", host: config.sandbox.host, key: status[SANDBOX_KEY] ? "stored" : "missing" }]] : []),
        ]),
        next: missing.length ? `${askToRun(`cd ${pg?.repo ?? args.repo ?? "<the repo>"} && open-mic keys`)}: it asks for ${missing.join(", ")}, and checks each key` : "all keys stored",
      });
    }),
  );

  server.registerTool(
    "setup_agent_computer",
    {
      title: "Set up the agent computer",
      description:
        "Creates (or reuses) the playground's agent computer on Runta, uploads the repo, runs its setup and start processes, starts the harness and fake service, and locks the network to the LLM hosts with the real key swapped in at Runta's gateway. Safe to run twice. Takes about a minute plus the agent's own setup.",
      inputSchema: playgroundArgs,
    },
    safely(async (args) => {
      if (!roundsAllowedHere()) return laptopRefusal();
      const pg = playgroundOf(args);
      const steps = stepLogger(pg.repo, "Installing your agent on its own computer", "the simulated users talk to it there", {});
      let result: Awaited<ReturnType<typeof setupForPlayground>>;
      try {
        result = await setupForPlayground(account(), pg, await buildHarnessBundle(), (step) => steps.log(setupWords(step)));
      } catch (err) {
        steps.stop("The install stopped: working out why");
        throw err;
      }
      steps.finish("Your agent is installed on its own computer");
      return text({ playground: pg.name, agent_computer: agentComputerName(pg), runtime_id: result.runtime_id, steps_seconds: Object.fromEntries(result.steps.map((s) => [s.step, s.seconds])) });
    }),
  );

  server.registerTool(
    "try_pair",
    {
      title: "Try one conversation",
      description:
        "Runs one conversation with the agent on its agent computer, sending the given user lines in order. Returns the transcript, the agent's calls to outside services (answered by the fake service), and the agent's tokens and cost from Runta. Use it to check the adapter and service briefs before running rounds.",
      inputSchema: {
        ...playgroundArgs,
        task_id: z.string().describe("A task id from the plan (sets the fake service's facts)"),
        lines: z.array(z.string()).min(1).describe("What the user says, one entry per turn"),
        timeout_s: z.number().positive().max(1800).optional().describe("Per-turn limit for the agent's reply (default 120)"),
      },
    },
    safely(async ({ task_id, lines, timeout_s, ...args }) => (roundsAllowedHere() ? text(await tryPair(account(), playgroundOf(args), { task_id, lines, timeout_s })) : laptopRefusal())),
  );

  server.registerTool(
    "run_pair",
    {
      title: "Run one pair",
      description:
        "Runs one pair from the plan on the agent computer: the simulated user (playing the persona, wanting the task) talks with the agent until it is satisfied, gives up, the agent says it is done, or a limit is hit; then the judge grades it against the task's success criteria and blames any failure on the agent, the simulated user, the fake service or the harness. Returns the transcript, the verdict, and the tokens and cost of the agent, the fake service, the simulated user and the judge, counted by our proxy (the last three run on the user's coding agent, at no extra cost, unless the plan names models for them).",
      inputSchema: {
        ...playgroundArgs,
        task_id: z.string().describe("A task id from the plan"),
        persona_id: z.string().describe("A persona id from the plan"),
        max_turns: z.number().int().positive().max(40).optional().describe("Simulated-user turns before stopping (default 12)"),
      },
    },
    safely(async ({ task_id, persona_id, max_turns, ...args }) => {
      if (!roundsAllowedHere()) return laptopRefusal();
      const pg = playgroundOf(args);
      const acct = account();
      const rt = await agentComputerReady(acct, pg);
      if (!rt) return text(`no agent computer for playground ${pg.name}: run setup_agent_computer first`, true);
      const plan = readPlan(pg);
      const link = harnessLink(rt, readAgentConfig(pg.repo), { patchRuntime: (id, body) => acct.rest.patchRuntime(id, body), players: playersOf(pg, plan) });
      return text(await runPair(link, plan, { task_id, persona_id, kind: "core" }, readPrices(pg.repo), { max_turns }));
    }),
  );

  server.registerTool(
    "shutdown_computers",
    {
      title: "Shut down the computers",
      description: "Deletes the playground's agent computer on Runta. Recorded fake-service replies stay in the repo.",
      inputSchema: playgroundArgs,
    },
    safely(async (args) => {
      const pg = playgroundOf(args);
      const acct = account();
      const id = (await findAgentComputer(acct, pg))?.id;
      return text(id ? `deleted agent computer ${agentComputerName(pg)} (${await shutdownAgentComputer(acct, pg)})` : "no agent computer to delete");
    }),
  );
}
