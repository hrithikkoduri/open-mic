// start_playground (SPEC §1, §5.9): the first call when the user says "agent playground". Names the playground,
// makes its folder, and returns the guide for going from the goal to a plan. rounds_guide: the first call on the
// playground computer.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { listPlaygrounds, nameProblem, Plan, planFile, playgroundDir, writeActivity } from "@agent-playground/core";
import { readState } from "@agent-playground/runner";
import { loadRuntaToken } from "@agent-playground/runta";
import { parse } from "yaml";
import { z } from "zod";
import { playgroundArgs, playgroundOf, repoArg, text } from "./args.ts";
import { planningGuide } from "./planning-guide.ts";
import { roundsGuide } from "./rounds-guide.ts";
import { welcomeFacts, welcomeGuide } from "./welcome.ts";

/** A short look at an existing playground: its goals, tasks and rounds so far. */
function summary(repo: string, name: string) {
  const pg = { repo, name };
  try {
    const plan = Plan.parse(parse(readFileSync(planFile(pg), "utf8")));
    const state = readState(pg, plan);
    return { goals: plan.goals.map((g) => g.text), tasks: plan.tasks.length, status: state.status, rounds: state.rounds.length, spent_usd: state.budget.spent_usd };
  } catch (err) {
    return { plan_problem: (err as Error).message.slice(0, 300) };
  }
}

/** Has the user signed in to Runta on this computer (apl login)? Read locally: no network, no account needed. */
const signedIn = () => {
  try {
    loadRuntaToken();
    return true;
  } catch {
    return false;
  }
};
/** A few words on where a playground stands, for the welcome. */
function whereItStands(repo: string, name: string): string {
  const s = summary(repo, name);
  if ("plan_problem" in s) return "its plan has a problem to fix";
  return s.rounds ? `${s.rounds} round${s.rounds === 1 ? "" : "s"} so far, $${s.spent_usd.toFixed(2)} spent` : "plan ready, no rounds yet";
}

export function registerPlaygroundTools(server: McpServer) {
  server.registerTool(
    "show_status",
    {
      title: "Show what you're doing",
      description:
        "Puts what you are doing now, and why, in the Agent Playground panel and on the progress page, so the user always knows. Call it at the start of every step (reading the agent, writing the plan, fixing round 2's failures…), in a few plain words each.",
      inputSchema: {
        ...repoArg,
        now: z.string().min(3).describe('What you are doing, in a few plain words: "Reading how your agent books flights"'),
        why: z.string().min(3).describe('Why, in one short line: "the tasks must use bookings it can really find"'),
      },
    },
    async ({ repo, now, why }) => text({ ok: true, shown: writeActivity(repo ?? process.cwd(), { now, why }) }),
  );

  server.registerTool(
    "welcome",
    {
      title: "Welcome the user",
      description:
        'Call this first when the user opens Agent Playground (apl\'s window sends "Start Agent Playground" as its first message) or asks what Agent Playground is or how to start. Returns the welcome to show: what it is, where they are, the steps, and the question of where to start, with options that fit this repo.',
      inputSchema: repoArg,
    },
    async ({ repo }) => {
      const dir = repo ?? process.cwd();
      return text(welcomeGuide(welcomeFacts(dir, signedIn(), (name) => whereItStands(dir, name))));
    },
  );

  server.registerTool(
    "start_playground",
    {
      title: "Start a playground",
      description:
        'Call this first whenever the user says "agent playground" (for example "test my agent in agent playground: it must never change the wrong booking"). A playground is one goal for this repo\'s agent, with its own plan, rounds, git branch and Runta computers; a repo can have several. Pick a short name from the goal (two or three lowercase words with hyphens, like wrong-booking) and tell the user the name. Returns the guide to follow, or, if the playground already exists, what it holds so far.',
      inputSchema: {
        ...repoArg,
        name: z.string().describe("The playground's name, from the goal: lowercase words with hyphens, like wrong-booking"),
        goal: z.string().optional().describe("What the user wants to be sure of, in their words"),
      },
    },
    async ({ repo, name, goal }) => {
      const result = startPlayground(repo ?? process.cwd(), name, goal);
      return text(result, !result.ok);
    },
  );

  server.registerTool(
    "rounds_guide",
    {
      title: "How to run the rounds",
      description:
        "Call this first when Claude Code starts on the playground computer. Returns the playground's goals, tasks, personas, pairs per round, stop rules (target pass rate, max rounds, budget) and rounds so far, plus the guide: talk to the user first, get their yes, then run the rounds on your own.",
      inputSchema: playgroundArgs,
    },
    async (args) => {
      try {
        return text(roundsGuide(playgroundOf(args)));
      } catch (err) {
        return text({ ok: false, error: (err as Error).message }, true);
      }
    },
  );
}

export function startPlayground(repo: string, name: string, goal?: string) {
  const problem = nameProblem(name);
  if (problem) return { ok: false as const, error: problem };
  const others = listPlaygrounds(repo).filter((n) => n !== name);
  if (existsSync(planFile({ repo, name })))
    return {
      ok: true as const,
      playground: name,
      exists: true,
      ...summary(repo, name),
      other_playgrounds: others,
      next: "This playground already has a plan. Ask the user whether to continue it (check_plan, then the rounds) or start a new one with another name.",
    };
  mkdirSync(playgroundDir({ repo, name }), { recursive: true });
  return {
    ok: true as const,
    playground: name,
    exists: false,
    other_playgrounds: Object.fromEntries(others.map((n) => [n, summary(repo, n)])),
    guide: planningGuide({ playground: name, goal, configExists: existsSync(join(repo, "agent-playground.yaml")), signedIn: signedIn() }),
  };
}
