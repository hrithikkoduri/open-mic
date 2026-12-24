// start_playground (SPEC §1, §5.9): the first call when the user says "open mic". Names the playground,
// makes its folder, and returns the guide for going from the goal to a plan. rounds_guide: the first call on the
// playground computer.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  driverFile,
  type Finding,
  finishedFile,
  linkSession,
  listPlaygrounds,
  MEASURES,
  nameProblem,
  Plan,
  planFile,
  playgroundDir,
  readAudit,
  readConfirm,
  reportTextPath,
  resolvePlayground,
  samplePairs,
  scoringOf,
  writeActivity,
  writeApproved,
  writeConfirm,
  writeMove,
} from "@open-mic/core";
import { readState } from "@open-mic/runner";
import { account, driverOfClient, githubStep, loadRuntaToken, missingKeys, readAgentConfig, readPlan, readWholePlan, type Driver } from "@open-mic/runta";
import { parse } from "yaml";
import { z } from "zod";
import { playgroundArgs, playgroundOf, repoArg, text } from "./args.ts";
import { planningGuide } from "./planning-guide.ts";
import { roundsGuide } from "./rounds-guide.ts";
import { welcomeFacts, welcomeGuide } from "./welcome.ts";
import { inApp, inWindow } from "./window-note.ts";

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

/** Has the user signed in to Runta on this computer (open-mic login)? Read locally: no network, no account needed. */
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

/** What the panel's steps are waiting on, as facts: signed in to Runta, and each key the agent needs stored. */
async function panelSteps(repo: string): Promise<{ signedIn: boolean; missingKeys: string[]; github?: "their move" }> {
  if (!signedIn()) return { signedIn: false, missingKeys: [] };
  let pg;
  try {
    pg = resolvePlayground(repo);
  } catch {
    pg = undefined; // no playground yet: the default endpoints
  }
  // The app has a step for GitHub: connect it, or skip. The terminal has none, and uses their own login.
  const github = pg && inApp() && (await githubStep(pg, account()))?.ask;
  return { signedIn: true, missingKeys: await missingKeys(account(), readAgentConfig(repo), pg), ...(github && { github: "their move" as const }) };
}

export function registerPlaygroundTools(server: McpServer) {
  server.registerTool(
    "show_move",
    {
      title: "Show the user's move",
      description:
        "Puts a move that only you know is the user's under YOUR MOVE in the Open Mic panel: answering your question, approving the plan. Call it right before you ask (AskUserQuestion) or wait on them, in a few plain words, and again with done: true as soon as they've done it. Don't use it for signing in or keys: the panel shows those by itself.",
      inputSchema: {
        ...repoArg,
        text: z.string().optional().describe('What is theirs to do: "Answer Claude Code\'s question on the left: start the first run?"'),
        why: z.string().optional().describe("Why, in one short line"),
        done: z.boolean().optional().describe("They've done it: clear the move"),
      },
    },
    async ({ repo, text: move, why, done }) => {
      const dir = repo ?? process.cwd();
      if (done || !move) return text({ ok: true, cleared: !writeMove(dir, undefined) });
      return text({ ok: true, shown: writeMove(dir, { text: move, ...(why && { why }) }) });
    },
  );

  server.registerTool(
    "confirm_plan",
    {
      title: "Have the user confirm the plan",
      description:
        'Turns the panel\'s Plan tab into a form and waits until the user confirms the plan there. In the form they switch tasks and simulated users on or off and set the dials (shuffled tests a round, how much service data changes, how often service calls fail and how, and what a miss does on each measure every test is scored on), each with a line saying what it does. Call it once check_plan passes, instead of asking "start?" yourself; first say one line: "Look at the plan in the panel on the right, change what you like, and confirm it there." Returns confirmed with what they chose (the plan file already holds it), or change_requested (ask what to change, edit the plan, check_plan, then confirm_plan again), or waiting (call it again). Only in the Open Mic window.',
      inputSchema: { ...playgroundArgs, wait_s: z.number().int().min(10).max(1800).optional() },
    },
    async ({ wait_s = 900, ...args }) => {
      const pg = playgroundOf(args);
      if (!inWindow())
        return text({ ok: false, error: "there is no panel here to show the form in", next: 'Show the plan in your message and ask with AskUserQuestion: "Start" or "Change the plan".' }, true);
      const pending = readConfirm(pg.repo);
      if (!pending || pending.playground !== pg.name || pending.confirmed_at || pending.change_requested_at) writeConfirm(pg.repo, { playground: pg.name, asked_at: new Date().toISOString() });
      const deadline = Date.now() + wait_s * 1000;
      let answer = readConfirm(pg.repo);
      while (answer && !answer.confirmed_at && !answer.change_requested_at && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        answer = readConfirm(pg.repo);
      }
      if (answer?.change_requested_at) {
        writeConfirm(pg.repo, undefined);
        return text({
          ok: true,
          answer: "change_requested",
          next: "The user wrote something instead of confirming. Answer it, or change the plan and run check_plan; ask only if it isn't clear what they want. Then call confirm_plan again.",
        });
      }
      if (!answer?.confirmed_at)
        return text({ ok: true, answer: "waiting", next: "The form is still open in the panel. Say in one line that the plan waits for their confirm on the right, then call confirm_plan again." });
      writeConfirm(pg.repo, undefined);
      // The user's confirm is the approval: from here on what the tests check stays as it is now (approved.ts).
      writeApproved(pg, readWholePlan(pg));
      const plan = readPlan(pg);
      const { core, fresh } = samplePairs(plan, 1);
      return text({
        ok: true,
        answer: "confirmed",
        chosen: {
          tasks: plan.tasks.map((t) => t.id),
          simulated_users: plan.personas.map((p) => p.name),
          tests_a_round: { own_user: core.length, shuffled: fresh.length },
          a_miss_on_each_measure: Object.fromEntries(scoringOf(plan).map((m) => [MEASURES[m.id].name, m.say])),
          ...(plan.services.length && { service_replies_that_change: plan.fake_service?.variation ?? 0, service_faults: plan.fake_service?.faults ?? "none" }),
          budget_usd: plan.budget_usd,
        },
        next: "Say in one line what they confirmed, then go on: check_key (wait_for_user if they still have to sign in or add a key), then the move to Runta.",
      });
    },
  );

  server.registerTool(
    "wait_for_user",
    {
      title: "Wait for the user's panel steps",
      description:
        "Waits while the user signs in to Runta and adds the LLM keys in the Open Mic panel (YOUR MOVE walks them through), and in the app connects GitHub or skips it, and returns as soon as all are done, so you carry on without them having to tell you. Up to wait_s seconds (default 600).",
      inputSchema: { ...repoArg, wait_s: z.number().int().min(10).max(1800).optional() },
    },
    async ({ repo, wait_s = 600 }) => {
      const dir = repo ?? process.cwd();
      const deadline = Date.now() + wait_s * 1000;
      let now = await panelSteps(dir);
      const ready = () => now.signedIn && !now.missingKeys.length && !now.github;
      while (!ready() && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 4000));
        now = await panelSteps(dir).catch(() => now);
      }
      const done = ready();
      return text({
        ok: done,
        ...now,
        next: done
          ? "Signed in and every key stored: say so in one line, then carry on."
          : `Still waiting on: ${[!now.signedIn && "signing in to Runta", now.missingKeys.length && `the key for ${now.missingKeys.join(", ")}`, now.github && "connecting GitHub for the pull request, or skipping it"].filter(Boolean).join(" and ")}. Say in one line it is under YOUR MOVE in the panel, then call wait_for_user again.`,
      });
    },
  );

  server.registerTool(
    "show_status",
    {
      title: "Show what you're doing",
      description:
        "Puts what you are doing now, and why, in the Open Mic panel and on the progress page, so the user always knows. Call it at the start of every step (reading the agent, writing the plan, fixing round 2's failures…), in a few plain words each.",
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
        'Call this first when the user opens Open Mic (open-mic\'s window sends "Start Open Mic" as its first message) or asks what Open Mic is or how to start. Returns the welcome to show: what it is, where they are, the steps, and the question of where to start, with options that fit this repo.',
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
        'Call this first whenever the user says "open mic" (for example "test my agent with open mic: it must never change the wrong booking"). A playground is one goal for this repo\'s agent, with its own plan, rounds, git branch and Runta computers; a repo can have several. Pick a short name from the goal (two or three lowercase words with hyphens, like wrong-booking) and tell the user the name. Returns the guide to follow, or, if the playground already exists, what it holds so far.',
      inputSchema: {
        ...repoArg,
        name: z.string().describe("The playground's name, from the goal: lowercase words with hyphens, like wrong-booking"),
        goal: z.string().optional().describe("What the user wants to be sure of, in their words"),
        findings: z
          .array(z.number().int())
          .optional()
          .describe("The numbers of the audit's findings it tests, when it starts from them: all in this one playground, and the audit then shows its result"),
        cost_round: z.boolean().optional().describe("When it starts from the audit: whether the user also picked cutting what the agent costs"),
      },
    },
    async ({ repo, name, goal, findings, cost_round }) => {
      const result = startPlayground(repo ?? process.cwd(), name, goal, driverOfClient(server.server.getClientVersion()?.name), { findings, costRound: cost_round });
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

/** What the user picked, as the goals the plan must hold. */
const oneOf = (f: Finding) => `${f.rule} (from the audit: ${f.risk})${f.scenario ? ` The user was shown this scenario, so make it one of the tasks: ${f.scenario}` : ""}`;
const fromAudit = (picked: Finding[]) =>
  picked.length === 1
    ? oneOf(picked[0])
    : `${picked.length} things the user picked from the audit. Give each a goal of its own in this one plan, however many that is, and at least one task (past five goals, one or two each):\n${picked.map((f) => `- ${oneOf(f)}`).join("\n")}`;
const costWords = (cheaper: boolean, tests: boolean) =>
  !cheaper
    ? "They did not pick cutting its cost: set optimize_tokens: false."
    : tests
      ? "They also picked cutting what it pays for again and again (the wastes in .open-mic/audit): keep optimize_tokens: true."
      : "They only picked cutting what it costs (the wastes in .open-mic/audit): keep optimize_tokens: true, and make the goals the main things it must still do right while it costs less.";

export function startPlayground(repo: string, name: string, goal?: string, driver?: Driver, { findings = [], costRound }: { findings?: number[]; costRound?: boolean } = {}) {
  const problem = nameProblem(name);
  if (problem) return { ok: false as const, error: problem };
  const others = listPlaygrounds(repo).filter((n) => n !== name);
  if (existsSync(finishedFile({ repo, name })))
    return {
      ok: false as const,
      error: `${name} is finished and set aside: its report is in ${reportTextPath(name)}`,
      next: "Pick another name for the new playground, for example by adding -2. The finished one stays as it is.",
    };
  if (existsSync(planFile({ repo, name })))
    return {
      ok: true as const,
      playground: name,
      exists: true,
      ...summary(repo, name),
      other_playgrounds: others,
      next: "This playground already has a plan. Ask the user whether to continue it (check_plan, then the rounds) or start a new one with another name.",
    };
  const audit = findings.length ? readAudit(repo) : undefined;
  const gone = findings.find((id) => !audit?.findings.some((f) => f.id === id));
  if (gone !== undefined) return { ok: false as const, error: `the audit has no finding ${gone}` };
  const from = findings.map((id) => linkSession(repo, id, name));
  mkdirSync(playgroundDir({ repo, name }), { recursive: true });
  if (driver) writeFileSync(driverFile({ repo, name }), driver + "\n"); // the window reopens it with the same agent
  return {
    ok: true as const,
    playground: name,
    exists: false,
    other_playgrounds: Object.fromEntries(others.map((n) => [n, summary(repo, n)])),
    guide: planningGuide({
      playground: name,
      goal: [...(from.length ? [fromAudit(from)] : goal ? [goal] : []), ...(costRound === undefined ? [] : [costWords(costRound, from.length > 0)])].join("\n") || undefined,
      configExists: existsSync(join(repo, "open-mic.yaml")),
      signedIn: signedIn(),
    }),
  };
}
