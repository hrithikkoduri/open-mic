// MCP tools for rounds (SPEC §5.1, §5.4): start_round, round_status, get_result, commit_round, write_report.
// The round runs in a background process (`open-mic runner`), so the tool returns at once; its progress is read from
// .open-mic/<playground>/state/state.json.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  guardPlan,
  handoffFile,
  lockPlan,
  playgroundBranch,
  readApproved,
  readAudit,
  reportFacts,
  reportFile,
  reportMarkdown,
  reportTextPath,
  reportTitle,
  ReportWords,
  stateDir,
  stepLogger,
  tokenFindingsFile,
  wordsProblems,
  writeApproved,
} from "@open-mic/core";
import {
  account,
  buildHarnessBundle,
  findAgentComputer,
  githubStep,
  harnessLink,
  PINNED_FILE,
  readAgentConfig,
  readPlan,
  readWholePlan,
  SETUP_WHY,
  setupForPlayground,
  setupPlaygroundComputer,
  driverOfClient,
} from "@open-mic/runta";
import { markWaiting, readPairRun, readState, refuseRound, reportData, runnerAlive, tokenEconomicsReport, watchRun, whyStop, writeState } from "@open-mic/runner";
import { z } from "zod";
import { playgroundArgs, playgroundOf, text } from "./args.ts";
import { stageAgentCode } from "./stage-agent-code.ts";
import { nextAfterStop } from "./stop-next.ts";
import { inApp, inWindow } from "./window-note.ts";
const failSafe =
  <A>(run: (args: A) => Promise<ReturnType<typeof text>>) =>
  async (args: A) => {
    try {
      return await run(args);
    } catch (err) {
      return text({ ok: false, error: (err as Error).message }, true);
    }
  };

/** The open-mic command: OPEN_MIC_BIN, next to this file when bundled (dist/), or the repo's dist/ when run from source. */
export function openMicPath(): string {
  const candidates = [process.env.OPEN_MIC_BIN, fileURLToPath(new URL("./open-mic.mjs", import.meta.url)), fileURLToPath(new URL("../../../dist/open-mic.mjs", import.meta.url))];
  const found = candidates.find((p): p is string => Boolean(p && existsSync(p)));
  if (!found) throw new Error("open-mic isn't built: run npm run build in open-mic");
  return found;
}

/** dist/ and skills/open-mic, shipped to the playground computer: next to this file when installed (dist/), or the checkout's when run from source. */
function shippedTools(): { distDir: string; skillsDir: string } {
  const installed = fileURLToPath(new URL("./", import.meta.url));
  const distDir = existsSync(join(installed, "open-mic-mcp.mjs")) ? installed : fileURLToPath(new URL("../../../dist/", import.meta.url));
  if (!existsSync(join(distDir, "open-mic-mcp.mjs"))) throw new Error("dist/ isn't built: run npm run build in open-mic");
  return { distDir, skillsDir: join(distDir, "..", "skills", "open-mic") };
}

/** The playground computer is where setup pinned the agent computer; a probe can say so with OPEN_MIC_ROUNDS_HERE=1. */
export const roundsAllowedHere = (pinnedFile = PINNED_FILE, env = process.env) => existsSync(pinnedFile) || env.OPEN_MIC_ROUNDS_HERE === "1";

const git = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const roundMarker = (playground: string, n: number) => `open-mic ${playground} round ${n}:`;
/** The token fixes get a commit of their own, after the last round's, so a reviewer sees them apart from the behaviour fixes. */
const tokenMarker = (playground: string, n: number) => `open-mic ${playground} tokens after round ${n}:`;

export function registerRoundTools(server: McpServer) {
  server.registerTool(
    "setup_playground_computer",
    {
      title: "Set up the playground computer",
      description:
        "Run it from the laptop as soon as the user says start (after check_key). Creates the agent computer (empty) and the playground computer on Runta, where Claude Code works from then on: installs Node, Claude Code, this MCP, open-mic and the skill, copies this repo with its git history onto the playground's branch, open-mic/<name> (only the first time), and gives that computer a Runta key that reaches only its agent computer. The panel shows each step and why. In the open-mic window, Claude Code then moves there by itself.",
      inputSchema: playgroundArgs,
    },
    failSafe(async (args) => {
      const pg = playgroundOf(args);
      // The user said start: the plan as it stands is the one they approved, if the plan form has not already said so.
      if (!readApproved(pg)) writeApproved(pg, readWholePlan(pg));
      if (inApp() && (await githubStep(pg, account()))?.ask)
        return text(
          {
            ok: false,
            error: "the user hasn't said yet how the pull request is opened: connecting GitHub, or skipping it, is under YOUR MOVE in the app",
            next: "Say so in one line, call wait_for_user, then setup_playground_computer again.",
          },
          true,
        );
      const steps = stepLogger(pg.repo, "Moving to Runta: setting up the playground computer", "so the work keeps going when your laptop sleeps", SETUP_WHY);
      const driver = driverOfClient(server.server.getClientVersion()?.name);
      const result = await setupPlaygroundComputer(account(), pg, { ...shippedTools(), log: steps.log, driver }).catch((err: unknown) => {
        steps.stop("Setting up the computer stopped: working out why");
        throw err;
      });
      steps.finish("The playground computer is ready: Claude Code moves there now", "it carries this conversation on");
      if (!inWindow()) return text(result);
      writeFileSync(handoffFile(pg.repo), JSON.stringify({ playground: pg.name, at: new Date().toISOString() }) + "\n");
      return text({
        ...result,
        next: `The open-mic window moves Claude Code to the playground computer by itself in a few seconds; this conversation continues there. In a few short lines tell the user: it moved so the work keeps going if the laptop sleeps; the watch link (${result.progress_page}); ${"none" in result.github ? `there will be no pull request (${result.github.none})` : `the PR opens at the end from their GitHub account (${result.github.repo})`}; and ${driver === "codex" ? "Codex there asks them to sign in once (it offers a device code)" : "if Claude Code there asks them to log in, they type /login once (it needs their Claude account on that computer)"}. Then stop: don't call more tools here.`,
      });
    }),
  );

  server.registerTool(
    "start_round",
    {
      title: "Start a round",
      description:
        "Starts round N in the background: the round's core pairs (the same every round) and fresh pairs (new each round), one at a time, with the simulated user and judge, the budget enforced before each pair. Returns at once; follow it with round_status. Use max_pairs for a small round while trying things out. With token_saving: true it runs the token-saving check instead: the core pairs once more on the final code, with Runta's token saving on (only after round_status says the rounds are over and the check is due).",
      inputSchema: {
        ...playgroundArgs,
        round: z.number().int().positive(),
        max_pairs: z.number().int().positive().optional().describe("Run at most this many pairs, core first"),
        token_saving: z.boolean().optional().describe("Run the token-saving check (core pairs, Runta's token saving on)"),
        keep_going: z.boolean().optional().describe("The user said to keep going after two rounds without progress (only after asking them)"),
        test_fix_why: z
          .string()
          .min(10)
          .optional()
          .describe(
            "Only when you changed how a test is delivered since the last round (the simulated user's instructions, a service's facts or brief): the bug in the test each change fixes. It is shown to the user. What a test checks can never change",
          ),
      },
    },
    failSafe(async ({ round, max_pairs, token_saving, keep_going, test_fix_why, ...args }) => {
      if (!roundsAllowedHere())
        return text(
          {
            ok: false,
            error: "rounds run only on the playground computer, so they keep going when the laptop sleeps and the user can watch them; this is the laptop",
            next: "Run setup_playground_computer. If it fails, tell the user its error in plain words and stop; don't run rounds on the laptop.",
          },
          true,
        );
      const pg = playgroundOf(args);
      const plan = readPlan(pg);
      const state = readState(pg, plan);
      const refused = refuseRound(state, plan, round, token_saving, keep_going);
      const stop = whyStop(state, plan);
      if (refused) return text({ ok: false, error: refused, next: token_saving || !stop ? "Call round_status to see what is due" : nextAfterStop(stop, state, plan) }, true);
      if (keep_going && stop?.reason === "no_progress") {
        state.keep_going_from = Math.max(...state.rounds.filter((r) => r.status === "done" && !r.token_saving).map((r) => r.n));
        writeState(pg, state);
      }
      if (state.status === "running" && runnerAlive(state.runner_pid)) return text({ ok: false, error: `round ${state.rounds.at(-1)?.n} is still running`, next: "Wait with round_status" }, true);
      if (state.rounds.some((r) => r.n === round && r.commit)) return text({ ok: false, error: `round ${round} is already committed`, next: `Start round ${round + 1}` }, true);
      // A run fixes the agent, never the test: what is checked must be as the user approved it.
      const whole = readWholePlan(pg);
      const guard = guardPlan(pg, whole, round, state.rounds.length > 0, test_fix_why);
      if (guard.refuse) return text({ ok: false, ...guard.refuse }, true);
      lockPlan(pg, whole, guard.fix);
      mkdirSync(stateDir(pg), { recursive: true });
      const logFile = join(stateDir(pg), `runner-round-${round}.log`);
      const out = openSync(logFile, "w");
      const child = spawn(
        process.execPath,
        [
          openMicPath(),
          "runner",
          "--repo",
          pg.repo,
          "--playground",
          pg.name,
          "--round",
          String(round),
          ...(max_pairs ? ["--max-pairs", String(max_pairs)] : []),
          ...(token_saving ? ["--token-saving"] : []),
        ],
        {
          detached: true,
          stdio: ["ignore", out, out],
          env: process.env,
        },
      );
      child.unref();
      await new Promise((r) => setTimeout(r, 3000));
      if (!runnerAlive(child.pid)) {
        const log = readFileSync(logFile, "utf8").slice(-2000);
        if (!readState(pg, readPlan(pg)).rounds.some((r) => r.n === round)) return text({ ok: false, error: "the runner stopped at once", log }, true);
      }
      return text({ ok: true, round, pid: child.pid, log: logFile, next: "Call round_status to follow it" });
    }),
  );

  server.registerTool(
    "round_status",
    {
      title: "Round status",
      description:
        "Progress of the current (or given) round: each pair's status, verdict, blame, reason and cost; pass rates; budget. Waits up to wait_s seconds for the next pair to finish if the round is running.",
      inputSchema: { ...playgroundArgs, round: z.number().int().positive().optional(), wait_s: z.number().int().min(0).max(600).optional().describe("Wait this long for progress (default 60)") },
    },
    failSafe(async ({ round, wait_s = 60, ...args }) => {
      const pg = playgroundOf(args);
      const plan = readPlan(pg);
      const snapshot = () => {
        const s = readState(pg, plan);
        const r = round ? s.rounds.find((x) => x.n === round) : s.rounds.at(-1);
        return { s, r, done: r ? r.pairs.filter((p) => p.status !== "queued" && p.status !== "running").length : 0 };
      };
      let now = snapshot();
      const deadline = Date.now() + wait_s * 1000;
      const startDone = now.done;
      while (now.r?.status === "running" && now.done === startDone && Date.now() < deadline) {
        markWaiting(pg); // someone is listening: the runner need not wake Claude Code when the round ends
        await new Promise((res) => setTimeout(res, 5000));
        now = snapshot();
        if (now.r?.status === "running" && !runnerAlive(now.s.runner_pid)) {
          Object.assign(now.r, { status: "stopped", ended_at: new Date().toISOString() });
          now.s.status = "fixing";
          writeState(pg, now.s);
        }
      }
      if (!now.r) return text({ ok: false, error: "no rounds yet", next: "start_round" }, true);
      const stop = now.r.status === "running" ? undefined : whyStop(now.s, plan);
      // The token round is the judge of the token fixes: if the agent passes fewer of the same tests than before, they go.
      const effect =
        now.r.token_saving && now.r.status === "done"
          ? tokenEconomicsReport(
              now.s.rounds.filter((r) => !r.token_saving),
              now.r,
            )
          : undefined;
      const undo =
        effect?.commit && effect.pass_rate.after < effect.pass_rate.before
          ? `With the token fixes the agent passes ${Math.round(effect.pass_rate.after * 100)}% of the ${effect.conversations} core tests; before them it passed ${Math.round(effect.pass_rate.before * 100)}%. Undo them: git revert --no-edit ${effect.commit}. Then write the report, and say in it plainly what you tried, that it cost a test, and that it was undone.`
          : undefined;
      return text({
        status: now.s.status,
        budget: now.s.budget,
        round: now.r,
        ...(undo && { token_fixes_cost_a_test: undo }),
        ...(now.r.status === "running" &&
          now.r.measuring && {
            measuring: `The token-saving check starts by sending the agent's last ${now.r.measuring.requests} LLM requests again, twice: with Runta's token saving off, then on. Pass ${now.r.measuring.pass === "off" ? "1" : "2"} of 2 is going. It takes a few minutes and no test runs until it is done, so every test still says queued. This is expected: don't check on the runner and don't restart it.`,
          }),
        ...(stop && { stop }),
        next:
          now.r.status === "running"
            ? "The round is still running. Call round_status again now (wait_s 600) and keep calling it until round.status is done. Don't end your turn and don't wait any other way (a shell loop, counting result files): tests that could not run write no result file, so such a wait never ends."
            : undo
              ? undo
              : stop
                ? nextAfterStop(stop, now.s, plan)
                : "Read failures with get_result, fix them, then commit_round",
      });
    }),
  );

  server.registerTool(
    "get_result",
    {
      title: "Get one pair's result",
      description:
        "One pair's full run in a round: the transcript with tool steps, the verdict with blame and evidence, costs, outside-service calls, the agent's own process log (tracebacks) and anything restarted before it.",
      inputSchema: { ...playgroundArgs, round: z.number().int().positive(), task_id: z.string(), persona_id: z.string() },
    },
    failSafe(async ({ round, task_id, persona_id, ...args }) => text(readPairRun(playgroundOf(args), round, task_id, persona_id))),
  );

  server.registerTool(
    "commit_round",
    {
      title: "Commit the round's fixes",
      description:
        "Commits what you changed in the agent's code since the round as one commit for round N on the playground's branch, then uploads the repo to the agent computer and restarts the agent there so the next round tests the fixes. Open Mic's own files (open-mic.yaml, .open-mic/: the plan, the adapter, the seed data) are never committed: they reach the agent computer, and the pull request holds only the agent's fixes. If you changed only those, nothing is committed and the agent computer is still updated. One commit per round: a second commit for the same round is refused.",
      inputSchema: {
        ...playgroundArgs,
        round: z.number().int().positive(),
        message: z.string().min(3).describe("What you fixed, in one line"),
        token_fixes: z.boolean().optional().describe("This commit holds the token fixes made after the last round (from token_findings), not behaviour fixes. It gets a commit of its own"),
      },
    },
    failSafe(async ({ round, message, token_fixes, ...args }) => {
      const pg = playgroundOf(args);
      const dir = pg.repo;
      const branch = playgroundBranch(pg.name);
      const on = git(dir, "rev-parse", "--abbrev-ref", "HEAD");
      if (on !== branch) return text({ ok: false, error: `the repo is on branch ${on}, not the playground's branch ${branch}`, next: `git checkout ${branch}, then commit_round again` }, true);
      const state = readState(pg, readPlan(pg));
      const r = state.rounds.find((x) => x.n === round);
      if (!r) return text({ ok: false, error: `round ${round} hasn't run` }, true);
      if (r.status === "running") return text({ ok: false, error: `round ${round} is still running` }, true);
      const marker = token_fixes ? tokenMarker(pg.name, round) : roundMarker(pg.name, round);
      if ((token_fixes ? r.token_commit : r.commit) || git(dir, "log", "--oneline", "--fixed-strings", `--grep=${marker}`))
        return text({ ok: false, error: token_fixes ? `the token fixes after round ${round} are already committed` : `round ${round} is already committed` }, true);
      // The commit is the agent's fixes and nothing else.
      if (!stageAgentCode(dir).length) {
        // Only the test setup changed (the plan, the adapter, the seed data): the agent computer still needs it.
        const sync = await setupForPlayground(account(), pg, await buildHarnessBundle());
        return text({
          ok: true,
          commit: null,
          note: "Nothing in the agent's code changed since the round, so there is nothing to commit. The test setup you changed is on the agent computer.",
          synced_to_agent_computer: sync.runtime_id,
          next: `start_round ${round + 1}`,
        });
      }
      const rate = (x?: number) => (x === undefined ? "-" : `${Math.round(x * 100)}%`);
      git(
        dir,
        "commit",
        "-m",
        `${marker} ${message}`,
        "-m",
        `Core pass rate ${rate(r.core_pass_rate)}, fresh ${rate(r.fresh_pass_rate)}, ${r.pairs.filter((p) => p.pass).length}/${r.pairs.length} pairs passed, $${r.usd.toFixed(4)}.`,
      );
      const sha = git(dir, "rev-parse", "--short", "HEAD");
      if (token_fixes) r.token_commit = sha;
      else r.commit = sha;
      writeState(pg, state);
      const sync = await setupForPlayground(account(), pg, await buildHarnessBundle());
      return text({ ok: true, commit: sha, synced_to_agent_computer: sync.runtime_id, next: `start_round ${round + 1}` });
    }),
  );

  server.registerTool(
    "token_findings",
    {
      title: "Find token waste in the last round",
      description:
        "Reads the LLM requests your agent really sent in the last finished round, conversation by conversation, and reports what it sees: how big the instructions and each tool's description are and how often each tool was called, how much came from cache, what changes between calls, which tool results are carried through later calls, what was called twice, each with what shows it and roughly what it costs a conversation. It reports; it does not prescribe. Call it when round_status says the token round is due. It reads only; nothing is sent to a model.",
      inputSchema: playgroundArgs,
    },
    failSafe(async (args) => {
      if (!roundsAllowedHere()) return text({ ok: false, error: "the agent's requests are kept on the agent computer: call this from the playground computer, after a round" }, true);
      const pg = playgroundOf(args);
      const plan = readPlan(pg);
      const state = readState(pg, plan);
      const last = state.rounds.filter((r) => !r.token_saving && r.status === "done").at(-1);
      if (!last) return text({ ok: false, error: "no round has finished yet", next: "start_round" }, true);
      const conversations = last.pairs
        .filter((p) => p.kind === "core" && p.status === "done")
        .flatMap((p) => {
          try {
            const run = readPairRun(pg, last.n, p.task_id, p.persona_id);
            const a = run.costs.agent;
            return [{ key: `${p.task_id} · ${p.persona_id}`, ids: run.agent_call_ids ?? [], sent: a.input + a.cache_read + a.cache_write_5m + a.cache_write_1h, cached: a.cache_read }];
          } catch {
            return []; // its result file is gone
          }
        });
      const rt = await findAgentComputer(account(), pg);
      if (!rt) return text({ ok: false, error: `no agent computer for playground ${pg.name}`, next: "setup_agent_computer" }, true);
      const report = await harnessLink(rt, readAgentConfig(pg.repo)).waste(conversations);
      const kept = { round: last.n, at: new Date().toISOString(), ...report };
      mkdirSync(stateDir(pg), { recursive: true });
      writeFileSync(tokenFindingsFile(pg), JSON.stringify(kept, null, 2) + "\n");
      return text({
        ...kept,
        next: [
          `These are measurements of round ${last.n}, not instructions. Your goal: make a conversation with this agent cost less, and leave what it says and does as it is. How is yours to work out: read the agent's code with these numbers beside you and look at the whole of it (what is sent on every call, what could be cached, what is said twice, what the model never needs, how many calls a conversation takes), then make the changes you judge best. The user is away and trusts your judgement: decide, don't ask.`,
          `Two things hold whatever you choose. What the tests check stays locked. And the token round is the judge: commit your changes with commit_round ${last.n} and token_fixes: true (their own commit, apart from the behaviour fixes), then start_round ${last.n + 1} with token_saving: true. It runs the core tests again on the changed code; if the agent passes fewer of them than before, the changes are undone. The tests reach only part of what the agent does, so weigh what a change could break that they would not show.`,
          report.findings.length
            ? ""
            : `Nothing stood out in the requests. If the code shows nothing worth changing either, say so in one line${plan.token_saving_check ? " and run the token round all the same: the plan asks for Runta's saving to be measured" : ", skip the token round, and go on to write_report"}.`,
        ]
          .filter(Boolean)
          .join(" "),
      });
    }),
  );

  server.registerTool(
    "write_report",
    {
      title: "Write the report",
      description:
        "The report the user keeps: shown in the app and on the watch page, downloadable as a PDF, and the pull request's text. Call it first without words: it answers with the run's numbers, the audit's findings and what to write. Then call it again with words. Open Mic works out every number itself; you write only what was caught, what was wrong and is fixed, and what is left.",
      inputSchema: { ...playgroundArgs, words: ReportWords.optional().describe("Your part of the report, once you have read what the first call answered") },
    },
    failSafe(async ({ words, ...args }) => {
      const pg = playgroundOf(args);
      const data = reportData(readState(pg, readPlan(pg)));
      const run = watchRun(pg, undefined, null);
      const facts = reportFacts(run);
      if (!words || !facts) {
        writeFileSync(reportFile(pg), JSON.stringify(data, null, 2) + "\n");
        const audit = readAudit(pg.repo);
        return text({
          ...data,
          ...(audit && { audit_caught: audit.findings.map((f) => ({ rule: f.rule, risk: f.risk, file: f.proof[0]?.file })) }),
          next: facts ? WRITE_THE_WORDS : "No test has finished, so there is nothing to report: tell the user what stopped the run.",
        });
      }
      const problems = wordsProblems(run, words);
      if (problems.length) return text({ ok: false, error: "the report names things that aren't in this run", problems, next: "Fix these and call write_report again with words" }, true);
      writeFileSync(reportFile(pg), JSON.stringify({ ...data, words }, null, 2) + "\n");
      writeFileSync(join(pg.repo, reportTextPath(pg.name)), reportMarkdown(facts, words));
      return text({
        ok: true,
        title: reportTitle(facts),
        pull_request_text: reportTextPath(pg.name),
        next: "The report is in the app and on the watch page, with a button to download it as a PDF. Go on to the pull request: its text is the file above, as it is.",
      });
    }),
  );
}

/** What makes the words good. The numbers are already on the page, so repeating them only makes it longer. */
const WRITE_THE_WORDS = [
  "Now write the words and call write_report again with them. Someone who has never seen this code reads it in two minutes: plain words, no file names in a sentence, no tool or function names, no numbers (the page shows them all beside your words).",
  "summary: one sentence with the worst thing the agent did to a user and that it no longer does.",
  "caught: what reading the code turned up before any test (audit_caught), most serious first, each a short sentence about what could go wrong for a user. Leave out what turned out not to matter.",
  'fixed: one entry for each real problem the tests found and you fixed, most serious first. title says what is true now ("It never touches someone else\'s booking"); was says what it did to a user before; now says what you changed and how that stops it; round and test point to the test that showed it. Join fixes that solve one problem.',
  "left: what still needs a person: a test that fails, a passed_with_a_warning worth fixing, a risk no test covers. Say it straight, and why it matters. Empty when there is nothing.",
].join("\n");
