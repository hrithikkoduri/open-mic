import { describe, expect, it } from "vitest";
import type { Scored } from "./measures.ts";
import { reportFacts, reportMarkdown, reportTitle, ReportWords, wordsProblems } from "./run-report.ts";
import type { WatchPair, WatchRun } from "./watch.ts";

const score = (over: Partial<Record<Scored["id"], boolean>> = {}): Scored[] => [
  { id: "job", say: "must", ok: over.job ?? true, text: "" },
  { id: "unasked", say: "must", ok: over.unasked ?? true, text: "It issued compensation, and nobody asked for it" },
  { id: "waste", say: "warn", ok: over.waste ?? true, text: "9 tool calls, usually 3" },
];
const pair = (task_id: string, pass: boolean, over: Partial<WatchPair> = {}): WatchPair => ({
  task_id,
  persona_id: "ana",
  kind: "core",
  status: "done",
  pass,
  turns: [],
  costs: { agent: { input: 0, cached: 0, cache_write: 0, output: 0, usd: 0.02 } },
  ...over,
});
const round = (n: number, pairs: WatchPair[], over: object = {}) => ({ n, status: "done", started_at: `2026-12-24T10:0${n}:00Z`, ended_at: `2026-12-24T10:0${n + 1}:00Z`, usd: 0.1, pairs, ...over });

const run = {
  playground: "p",
  repo: "airline",
  agent: "Airline agent",
  branch: "b",
  goals: [{ id: "g", text: "Never changes a booking | unasked" }],
  tasks: [
    { id: "cancel", title: "Cancel the right flight", goal_ids: ["g"] },
    { id: "ask", title: "Only asks", goal_ids: ["g"] },
  ],
  personas: [{ id: "ana", name: "Ana", behaviour: "Calm" }],
  played: {},
  target: 0.9,
  budget: { limit_usd: 25, spent_usd: 1.5 },
  rounds: [
    round(1, [pair("cancel", false, { score: score({ job: false }) }), pair("ask", false, { score: score({ unasked: false }) })]),
    round(2, [pair("cancel", true, { score: score({ waste: false }) }), pair("ask", true, { score: score() }), pair("ask", true, { kind: "fresh", status: "error" })]),
    round(3, [pair("cancel", true, { costs: { agent: { input: 0, cached: 0, cache_write: 0, output: 0, usd: 0.01 } } })], { token_saving: true }),
  ],
  claude: [],
  commits: [],
} satisfies WatchRun;
const words: ReportWords = {
  summary: "It canceled the wrong flight, and no longer does.",
  caught: [{ what: "It could cancel without asking", file: "tools.py" }],
  fixed: [{ title: "It asks first", was: "It canceled at once.", now: "It needs a yes.", round: 1, test: { task_id: "cancel", persona_id: "ana" } }],
  left: [{ title: "Pin the versions", why: "A fresh install could break it." }],
};

describe("what the report says of a run", () => {
  const f = reportFacts(run)!;

  it("counts from the tests themselves, leaving out one that couldn't run", () => {
    expect(f).toMatchObject({ first: { ok: 0, of: 2 }, last: { ok: 2, of: 2 }, conversations: 5, minutes: 3, core: 2, fresh: 1 });
    expect(f.rounds.map((r) => r.label)).toEqual(["Round 1", "Round 2", "Cost check"]);
    expect(reportTitle(f)).toBe("2 of 2 tests pass, up from 0");
  });

  it("holds a goal by a test's own rules, and counts each measure apart", () => {
    expect(f.goals[0]).toMatchObject({ first: { ok: 1, of: 2 }, last: { ok: 2, of: 2 } });
    expect(f.measures.find((m) => m.id === "unasked")).toMatchObject({ first: { ok: 1, of: 2 }, last: { ok: 2, of: 2 } });
    expect(f.warned).toEqual([{ title: "Cancel the right flight", warnings: ["9 tool calls, usually 3"] }]);
  });

  it("compares the cost of the same conversations, first round to last", () => {
    expect(f.usd_per_conversation).toEqual({ before: 0.02, after: 0.01 });
  });

  it("has nothing to say before a test has finished", () => {
    expect(reportFacts({ ...run, rounds: [round(1, [pair("cancel", false, { status: "running" })])] })).toBeUndefined();
  });

  it("becomes the pull request's text, with every part and a table that holds", () => {
    const md = reportMarkdown(f, words);
    for (const s of [
      "# 2 of 2 tests pass, up from 0",
      "## What the audit caught",
      "(`tools.py`)",
      "## How it was tested",
      "## What was fixed",
      "- **Before:** It canceled at once.",
      "## Still worth doing",
      "One conversation costs $0.010",
    ])
      expect(md).toContain(s);
    expect(md).toContain("| Never changes a booking \\| unasked | 1 of 2 | 2 of 2 |");
  });
});

describe("the coding agent's words", () => {
  it("may only point at rounds and tests that happened", () => {
    expect(wordsProblems(run, words)).toEqual([]);
    const wrong = {
      ...words,
      fixed: [
        { ...words.fixed[0], round: 7 },
        { ...words.fixed[0], test: { task_id: "refund", persona_id: "ana" } },
      ],
    };
    expect(wordsProblems(run, wrong)).toEqual(['fixed "It asks first": there was no round 7', 'fixed "It asks first": round 1 has no test refund with ana']);
  });

  it("stay short enough to read", () => {
    expect(ReportWords.safeParse({ ...words, summary: "x".repeat(241) }).success).toBe(false);
  });
});
