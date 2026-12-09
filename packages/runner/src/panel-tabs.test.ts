import { describe, expect, it } from "vitest";
import { auditTab, planTab, roundsTab, tabBar } from "./panel-tabs.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));

describe("panel tabs", () => {
  it("names every view with its number key, and where each sits for clicks", () => {
    const bar = tabBar("Plan", 40);
    expect(plain(bar.lines)[0]).toBe("  Audit 1   Plan 2   Rounds 3");
    expect(bar.ranges).toEqual([
      { tab: "Audit", from: 3, to: 9 },
      { tab: "Plan", from: 13, to: 18 },
      { tab: "Rounds", from: 22, to: 29 },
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
    expect(lines).toContain("  ✓ Cancel after confirming                1");
    expect(lines).toContain(' ▌✗ "Cancel my flight", no details       1,2'); // the cursor on the second task
    expect(lines).toContain("  · Pick the afternoon NY982               2");
    expect(listing.items.map((i) => lines[i].slice(4, 10))).toEqual(["Cancel", '"Cance', "Pick t"]);
    expect(lines.slice(-2)).toEqual(["  SIMULATED USERS · 1", "  ● Calm and precise"]);
    const played = plain(planTab({ ...plan, played: { "pick-ny982": "calm" }, freshPerRound: 3 }, {}, 66).lines);
    expect(played).toContain("  each round: each task with the user shown, plus 3 new task + user pairs");
    expect(played.find((l) => l.includes("Pick the afternoon"))).toMatch(/calm and precise {4}2$/); // goal numbers right-aligned under the widest ("1,2");
  });

  it("shows rounds newest first, with pass rates and failures", () => {
    const listing = roundsTab(
      [
        { n: 1, running: false, core: 0.42, fresh: 0.4, failures: [{ task_id: "t", persona_id: "p", reason: "Cancelled PA441 instead of LL0EZ6." }] },
        { n: 2, running: true, core: 0.7, failures: [] },
      ],
      46,
      0,
    );
    const lines = plain(listing.lines);
    expect(lines.filter((l) => l.includes("Round"))).toEqual(["  Round 2  running    core 70%   new –", "  Round 1    core 42%   new 40%"]);
    expect(lines).toContain(" ▌✗ Cancelled PA441 instead of LL0EZ6.");
    expect(listing.items).toHaveLength(1);
  });
});
