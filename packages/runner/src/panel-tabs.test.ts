import { describe, expect, it } from "vitest";
import { auditTab, planTab, roundsTab, tabBar, tokenChart } from "./panel-tabs.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));

describe("panel tabs", () => {
  it("names every view with its number key, and where each sits for clicks", () => {
    const bar = tabBar("Plan", 40);
    expect(plain(bar.lines)[0]).toBe("  Audit 1   Plan 2   Rounds 3   Map 4");
    expect(bar.ranges).toEqual([
      { tab: "Audit", from: 3, to: 9 },
      { tab: "Plan", from: 13, to: 18 },
      { tab: "Rounds", from: 22, to: 29 },
      { tab: "Map", from: 33, to: 37 },
    ]);
  });

  it("shows audit.md readable: headings, bullets, numbered items, wrapped to the panel", () => {
    const lines = plain(auditTab("# Agent audit\n\n- **Secrets:** none found.\n\n1. Cancelling without asking: `cancel_flight` takes no arguments and cancels whatever flight is in context.", 40));
    expect(lines).toEqual([
      "",
      "  Agent audit",
      "",
      "  • Secrets: none found.",
      "",
      "  1. Cancelling without asking:",
      "     cancel_flight takes no arguments",
      "     and cancels whatever flight is in",
      "     context.",
    ]);
  });

  it("lists goals, tasks with their last result, who plays them and goals, and the simulated users", () => {
    const plan = {
      goals: [
        { id: "confirm-first", text: "Asks before any change: never cancels until the customer says yes" },
        { id: "right-booking", text: "Changes only the customer's own booking. Never a default or demo one." },
      ],
      tasks: [
        { id: "cancel-confirmed", title: "Cancel after confirming", goal_ids: ["confirm-first"] },
        { id: "cancel-vague", title: '"Cancel my flight", no details', goal_ids: ["confirm-first", "right-booking"] },
        { id: "pick-ny982", title: "Pick the afternoon NY982", goal_ids: ["right-booking"] },
      ],
      personas: [{ id: "calm", name: "Calm and precise" }],
    };
    const listing = planTab(plan, { "cancel-confirmed": true, "cancel-vague": false }, 46, 1);
    const lines = plain(listing.lines);
    expect(lines).toContain("  1  Asks before any change"); // up to the colon
    expect(lines.join(" ")).toContain("Changes only the customer's own");
    expect(lines.join(" ")).not.toContain("Never a default"); // the first sentence only
    // a table with headers, so the goal numbers say what they are
    expect(lines.find((l) => l.includes("Task"))).toMatch(/│ Task +│ Simulated user +│ Goal +│/);
    const rows = listing.items.map((i) => lines[i]);
    expect(rows[0]).toMatch(/^  │ ✓ │ Cancel af… +│ +│ 1 +│$/);
    expect(rows[1]).toMatch(/^▌ │ ✗ │ "Cancel m… +│ +│ 1,2 +│$/); // the cursor on the second task
    expect(rows[2]).toMatch(/^  │ · │ Pick the … +│ +│ 2 +│$/);
    expect(lines.slice(-5)).toEqual(["  SIMULATED USERS · 1", "  ● Calm and precise", "", "  BETWEEN ROUNDS", "  0 shuffled tests a round (a task with a user other than its own)"]);
    const played = plain(planTab({ ...plan, played: { "pick-ny982": "calm" }, freshPerRound: 3 }, {}, 66).lines);
    expect(played).toContain("  every round: each task with its own user (shown), plus 3 shuffled");
    const named = plain(
      planTab(
        {
          ...plan,
          personas: [{ id: "calm", name: "Priya Shah", behaviour: "Calm and precise" }],
          played: { "pick-ny982": "calm" },
          freshPerRound: 1,
          services: [{ name: "orders" }],
          fake_service: { variation: 0.3, faults: { rate: 0.1, kinds: ["down", "rate_limited"], refused: ["orders"] } },
        },
        {},
        110,
      ).lines,
    );
    expect(named.find((l) => l.includes("Pick the afternoon"))).toMatch(/│ Priya Shah +│ 2 +│$/); // a person's name keeps its capitals
    expect(named).toContain("  ● Priya Shah · Calm and precise");
    expect(named.slice(-3)).toEqual([
      "  1 shuffled test a round (a task with a user other than its own)",
      "  30% of service replies written fresh each round",
      "  10% of service calls fail on purpose (down, rate limited; 401 and 403 on orders)",
    ]);
    expect(played.find((l) => l.includes("Pick the afternoon"))).toMatch(/│ calm and precise +│ 2 +│$/); // an older plan's user is a behaviour, in lower case
  });

  it("draws a pass-rate bar per finished round, the target marked", () => {
    const chart = plain(
      roundsTab(
        [
          { n: 1, running: false, core: 0.1, fresh: 0, pairs: [] },
          { n: 2, running: false, core: 1, fresh: 1, pairs: [] },
        ],
        60,
      ).lines,
    );
    expect(chart.some((l) => l.includes("Pass rate by round") && l.includes("target 90% ┊"))).toBe(true);
    expect(chart.find((l) => l.startsWith("  Round 2"))).toMatch(/█+ 100%  new 100%$/);
    expect(chart.find((l) => l.startsWith("  Round 1"))).toContain("┊");
  });

  it("shows every test of each round, newest first: how it went, the task, the simulated user, core or new", () => {
    const pair = (task_id: string, status: string, pass?: boolean, reason?: string) => ({ task_id, persona_id: "calm", kind: "core" as const, status, pass, reason });
    const names = { task: (id: string) => ({ t1: "Cancel the right flight", t2: "Seat change" })[id] ?? id, persona: () => "Calm and precise" };
    const listing = roundsTab(
      [
        { n: 1, running: false, core: 0.5, fresh: 0.4, pairs: [pair("t1", "done", false, "Cancelled PA441 instead of LL0EZ6. More."), pair("t2", "done", true)] },
        { n: 2, running: true, pairs: [pair("t1", "running"), pair("t2", "queued")] },
      ],
      90,
      0,
      undefined,
      names,
    );
    const lines = plain(listing.lines);
    expect(lines.filter((l) => l.includes("ROUND")).map((l) => l.replace(/\s+/g, " ").trim())).toEqual(["ROUND 2 running 0 of 2 done", "ROUND 1 done 2 of 2 done"]);
    expect(lines).toContain("  ● 1 running   · 1 waiting");
    expect(lines).toContain("  repeat tests 50%   new tests 40%");
    expect(lines.some((l) => l.startsWith("  ┌───┬"))).toBe(true);
    expect(lines.find((l) => l.includes("Cancel the right flight") && l.includes("●"))).toMatch(/│ Calm and precise\s+│ every round │$/);
    const picked = plain(roundsTab([{ n: 1, running: false, pairs: [pair("t1", "done", false, "Cancelled PA441 instead of LL0EZ6.")] }], 70, 0, undefined, names).lines);
    expect(picked).toContain("  Cancelled PA441 instead of LL0EZ6."); // below the table, for the picked test
    expect(listing.items).toHaveLength(4);
  });
});

describe("the token fixes in the panel", () => {
  const effect = {
    before_round: 2,
    after_round: 3,
    conversations: 11,
    usd_per_conversation: { before: 0.07, after: 0.041, change_pct: -41.4 },
    input_tokens_per_conversation: { before: 84_300, after: 51_000, change_pct: -39.5 },
    pass_rate: { before: 1, after: 1 },
  };

  it("draws one conversation before and after as two bars to the same scale", () => {
    const lines = plain(tokenChart(effect, 74));
    expect(lines[0]).toBe("  Token fixes  one conversation with your agent, over 11 tests");
    expect(lines[1]).toBe(`  before   ${"█".repeat(30)}  $0.070  84.3k tokens`);
    expect(lines[2]).toBe(`  after    ${"█".repeat(18)}${"░".repeat(12)}  $0.041  51.0k tokens`);
    expect(lines[3]).toBe("  -41.4% cost a conversation   tests still pass: 100% (was 100%)");
  });

  it("says when fewer tests pass, and draws nothing before the token round has run", () => {
    expect(plain(tokenChart({ ...effect, pass_rate: { before: 1, after: 0.82 } }, 74))[3]).toMatch(/fewer tests pass than before: 82% \(was 100%\)/);
    expect(tokenChart(undefined, 74)).toEqual([]);
  });
});
