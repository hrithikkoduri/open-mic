import { describe, expect, it } from "vitest";
import { Plan } from "./plan.ts";
import { assembleRun, claudeEvents, commitRound, parsePatch, redact } from "./watch.ts";

const row = (o: object) => JSON.stringify({ timestamp: "2026-12-09T03:00:00.000Z", ...o });
const assistant = (content: object[]) => row({ type: "assistant", message: { content } });
const tool = (name: string, input: object) => assistant([{ type: "tool_use", name, input }]);
const own = (name: string, input: object = {}) => tool(`mcp__plugin_open-mic_open-mic__${name}`, input);

describe("claudeEvents", () => {
  it("turns the session log into what Claude Code said, reported, edited and ran", () => {
    const log = [
      row({ type: "user", message: { content: "Start Open Mic" } }),
      assistant([{ type: "text", text: "Reading the agent." }]),
      own("show_status", { now: "Auditing your agent", why: "find risky tools" }),
      tool("Edit", { file_path: "/work/airline/airline/tools.py", old_string: "a\nb", new_string: "a\nc\nd" }),
      tool("Bash", { command: "pytest -q", description: "Run the agent's tests" }),
    ].join("\n");
    expect(claudeEvents(log)).toMatchObject([
      { kind: "user", text: "Start Open Mic", where: "laptop" },
      { kind: "say", text: "Reading the agent." },
      { kind: "status", now: "Auditing your agent", why: "find risky tools" },
      { kind: "tool", tool: "Edit", file: "airline/tools.py", added: 3, removed: 2, diff: "-a\n-b\n+a\n+c\n+d" },
      { kind: "tool", tool: "Bash", title: "Run the agent's tests", detail: "pytest -q" },
    ]);
  });

  it("marks the move to the playground computer, says playground steps in plain words, and collapses repeated polls", () => {
    const log = [
      row({ type: "user", message: { content: "open mic: setup_playground_computer finished. You are now Claude Code on the playground computer for the playground x." } }),
      own("start_round", { round: 2 }),
      own("round_status", { round: 2 }),
      own("round_status", { round: 2 }),
      own("commit_round", { round: 2, message: "Add lookup_booking" }),
      row({ type: "user", message: { content: "<task-notification>x</task-notification>" } }),
    ].join("\n");
    expect(claudeEvents(log).map((e) => (e.kind === "tool" ? e.title : e.kind))).toEqual(["moved", "Started round 2", "Watching round 2", "Committed round 2's fixes"]);
    expect(claudeEvents(log).every((e) => e.where === "playground")).toBe(true);
  });

  it("keeps a question's choices, and the answer once it is given", () => {
    const ask = { type: "tool_use", id: "t1", name: "AskUserQuestion", input: { questions: [{ question: "Where do you want to start?", options: [{ label: "Audit my agent" }, { label: "Test something" }] }] } };
    const asked = [row({ type: "assistant", message: { content: [ask] } })];
    expect(claudeEvents(asked.join("\n"))).toMatchObject([{ kind: "tool", tool: "Ask", title: "Asked you: Where do you want to start?", options: ["Audit my agent", "Test something"] }]);
    expect(claudeEvents(asked.join("\n"))[0]).not.toHaveProperty("answer");
    const answered = [...asked, row({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "Audit my agent" }] } })];
    expect(claudeEvents(answered.join("\n"))).toMatchObject([{ tool: "Ask", answer: "Audit my agent" }]);
  });

  it("never keeps the progress link's token", () => {
    expect(redact("https://8080-x.runta.dev/?t=zH7abcdefghijklmnop")).toBe("https://8080-x.runta.dev/?t=[hidden]");
    expect(redact("cd /Users/someone/dev/airline && ls")).toBe("cd ~/dev/airline && ls");
    expect(JSON.stringify(claudeEvents(assistant([{ type: "text", text: "Watch: https://8080-x.runta.dev/?t=zH7abcdefghijklmnop" }])))).not.toContain("zH7");
  });
});

describe("assembleRun", () => {
  const plan = Plan.parse({
    version: 1,
    goals: [{ id: "g", text: "Never changes the wrong booking" }],
    personas: [{ id: "p1", name: "Calm and precise", clarity: "precise", expertise: "familiar", patience: "high", voice: "plain" }],
    tasks: [{ id: "t1", title: "Seat change", goal_ids: ["g"], opening: "Taylor Lee wants seat 12C", hidden_details: ["Confirmation LL0EZ6"], success_criteria: ["Changes LL0EZ6 only"] }],
    seed: 1,
    fresh_per_round: 0,
    budget_usd: 2,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: "gpt-5.4-mini" },
  });
  const at = "2026-12-08T06:00:00.000Z";

  it("puts the plan, the rounds, each pair's conversation and the pull request together", () => {
    const run = assembleRun({
      playground: "wrong-booking",
      repo: "airline",
      branch: "open-mic/wrong-booking",
      plan,
      state: {
        playground_id: "wrong-booking",
        status: "running",
        budget: { limit_usd: 2, spent_usd: 0.4, warned: false },
        rounds: [
          {
            n: 1,
            status: "running",
            started_at: at,
            usd: 0.4,
            pairs: [{ task_id: "t1", persona_id: "p1", kind: "core", status: "done", pass: false, blame: "agent", reason: "Changed IR-D204", usd: 0.4 }],
          },
        ],
      },
      pairFile: () => ({
        turns: [{ role: "user", text: "See https://8080-x.runta.dev/?t=zH7abcdefghijklmnop", at }],
        verdict: { evidence: ["AGENT: done"] },
        started_at: at,
        ended_at: at,
        end_reason: "user_satisfied",
        costs: { agent: { input: 9000, cache_read: 21000, cache_write_5m: 400, cache_write_1h: 100, output: 1200, usd: 0.3 }, judge: { usd: 0.1 } },
      }),
      claudeLog: assistant([{ type: "text", text: "The fixes are in https://github.com/someone/airline/pull/7" }]),
      commits: [],
    });
    expect(run).toMatchObject({
      target: 0.9,
      played: { t1: "p1" },
      budget: { limit_usd: 2, spent_usd: 0.4 },
      rounds: [
        {
          n: 1,
          pairs: [
            {
              status: "done",
              pass: false,
              blame: "agent",
              reason: "Changed IR-D204",
              evidence: ["AGENT: done"],
              end_reason: "user_satisfied",
              usd: 0.4,
              // Who spent it, with the tokens: what the token economics are drawn from. An older file has only the cost.
              costs: { agent: { input: 9000, cached: 21000, cache_write: 500, output: 1200, usd: 0.3 }, judge: { input: 0, cached: 0, cache_write: 0, output: 0, usd: 0.1 } },
              turns: [{ role: "user", text: "See https://8080-x.runta.dev/?t=[hidden]" }],
            },
          ],
        },
      ],
      pr: { url: "https://github.com/someone/airline/pull/7", number: 7 },
    });
    expect(run.recorded).toBeUndefined();
    expect(JSON.stringify(run)).not.toContain("Confirmation LL0EZ6");
  });

  it("shows a pair with no file yet from its summary alone", () => {
    const run = assembleRun({
      playground: "wrong-booking",
      repo: "airline",
      branch: "b",
      plan,
      state: {
        playground_id: "wrong-booking",
        status: "running",
        budget: { limit_usd: 2, spent_usd: 0, warned: false },
        rounds: [{ n: 1, status: "running", started_at: at, usd: 0, pairs: [{ task_id: "t1", persona_id: "p1", kind: "core", status: "error", error: "the agent's service wouldn't start" }] }],
      },
      pairFile: () => undefined,
      claudeLog: "",
      commits: [],
      recorded: true,
    });
    expect(run.rounds[0].pairs[0]).toMatchObject({ status: "error", reason: "the agent's service wouldn't start", turns: [] });
    expect(run).toMatchObject({ recorded: true, claude: [] });
    expect(run.pr).toBeUndefined();
  });
});

describe("parsePatch", () => {
  it("splits a commit's patch into its files with their line counts", () => {
    const patch = [
      "diff --git a/airline/tools.py b/airline/tools.py",
      "index 111..222 100644",
      "--- a/airline/tools.py",
      "+++ b/airline/tools.py",
      "@@ -1,2 +1,3 @@",
      " keep",
      "-old",
      "+new",
      "+more",
      "diff --git a/airline/checks.py b/airline/checks.py",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/airline/checks.py",
      "@@ -0,0 +1 @@",
      "+x = 1",
    ].join("\n");
    expect(parsePatch(patch)).toMatchObject([
      { path: "airline/tools.py", status: "M", added: 2, removed: 1 },
      { path: "airline/checks.py", status: "A", added: 1, removed: 0 },
    ]);
    expect(commitRound("open-mic booking-safety round 2: Add lookup")).toBe(2);
  });
});
