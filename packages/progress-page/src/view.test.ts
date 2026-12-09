import { describe, expect, it } from "vitest";
import type { WatchPair, WatchRun } from "@open-mic/core";
import { ms, prepare, reveal, snapshot } from "./view.ts";

const T = (s: number) => new Date(Date.UTC(2026, 11, 8, 6, 0, s)).toISOString();
const pair = (over: Partial<WatchPair>): WatchPair => ({ task_id: "t1", persona_id: "curt-impatient", kind: "core", status: "done", turns: [], ...over });
const run = (over: Partial<WatchRun>): WatchRun => ({
  playground: "wrong-booking",
  repo: "airline",
  branch: "open-mic/wrong-booking",
  goals: [{ id: "g", text: "Never changes the wrong booking" }],
  tasks: [{ id: "t1", title: "Seat change", goal_ids: ["g"], opening: "Taylor Lee, on today's flight, wants seat 12C." }],
  personas: [{ id: "curt-impatient", name: "Curt and impatient" }],
  played: { t1: "curt-impatient" },
  target: 0.9,
  budget: { limit_usd: 5, spent_usd: 1.2 },
  rounds: [],
  claude: [],
  commits: [],
  ...over,
});
const turns = [
  { role: "user" as const, text: "Move me to 12C", at: T(11) },
  { role: "agent" as const, text: "Done", at: T(14) },
];

describe("snapshot of a recorded run", () => {
  const recorded = run({
    recorded: true,
    rounds: [
      {
        n: 1,
        status: "done",
        started_at: T(10),
        ended_at: T(30),
        usd: 0.5,
        pairs: [
          pair({ pass: false, blame: "agent", started_at: T(10), ended_at: T(20), usd: 0.3, turns }),
          pair({ task_id: "t1", persona_id: "curt-impatient", kind: "fresh", pass: true, started_at: T(21), ended_at: T(30), usd: 0.2 }),
        ],
      },
    ],
    claude: [{ at: T(40), where: "playground", kind: "status", now: "Done: PR opened" }],
    pr: { url: "https://github.com/someone/airline/pull/7", number: 7 },
  });
  const at = (s: number) => snapshot(prepare(recorded), ms(T(s)));

  it("shows only what had happened by then", () => {
    expect(at(5)).toMatchObject({ rounds: [], phase: { key: "setup" }, spent: 0 });
    expect(at(12).rounds[0]).toMatchObject({ running: true, passed: 0, done: 0, pairs: [{ status: "live", turns: [{ text: "Move me to 12C" }] }, { status: "queued" }] });
    expect(at(15).rounds[0].pairs[0].status).toBe("judging");
    expect(at(25).rounds[0]).toMatchObject({ failed: 1, usd: 0.3, pairs: [{ status: "failed" }, { status: "live" }] });
    expect(at(35)).toMatchObject({ rounds: [{ running: false, passed: 1, failed: 1, usd: 0.5 }], phase: { key: "fixing" }, pr: undefined });
    expect(at(41)).toMatchObject({ phase: { key: "done" }, stage: 4, pr: { number: 7 } });
  });

  it("names the person from the task and reads the behaviour's mood", () => {
    expect(at(12).live?.person).toEqual({ name: "Taylor Lee", first: "Taylor", mood: "curt", behaviour: "Curt and impatient" });
  });
});

describe("a named simulated user", () => {
  it("is the person, whatever the task's opening says", () => {
    const named = run({
      personas: [{ id: "priya", name: "Priya Shah", behaviour: "Curt and impatient" }],
      tasks: [{ id: "t1", title: "Seat change", goal_ids: ["g"], opening: "On today's flight, wants seat 12C." }],
    });
    expect(prepare(named).person("t1", "priya")).toEqual({ name: "Priya Shah", first: "Priya", mood: "curt", behaviour: "Curt and impatient" });
  });
});

describe("snapshot of a live run", () => {
  it("shows everything the server sent, whatever this browser's clock says", () => {
    const live = run({
      rounds: [
        {
          n: 1,
          status: "running",
          started_at: T(10),
          usd: 0.3,
          pairs: [pair({ pass: true, usd: 0.3 }), pair({ status: "running", turns }), pair({ status: "queued" }), pair({ status: "error", reason: "the agent's service wouldn't start" })],
        },
      ],
      pr: { url: "https://github.com/someone/airline/pull/7", number: 7 },
    });
    const snap = snapshot(prepare(live), ms(T(0))); // a browser clock behind the server's
    // A test that could not run is not a failure: it has its own count.
    expect(snap.rounds[0]).toMatchObject({ running: true, passed: 1, failed: 0, broken: 1, done: 2, pairs: [{ status: "passed" }, { status: "live" }, { status: "queued" }, { status: "broken" }] });
    expect(snap.live?.turns).toHaveLength(2);
    expect(snap).toMatchObject({ spent: 1.2, phase: { key: "done" }, pr: { number: 7 } });
  });
});

describe("reveal", () => {
  it("shows text as it is written and never leaves markdown marks open", () => {
    const text = "The **worst bug** was `update_seat`.";
    expect(reveal(text, 0, 5000)).toBe(text);
    expect(reveal(text, 0, 180)).toBe("The **worst **");
    expect(reveal(text, 0, 420)).toBe("The **worst bug** was `update_`");
  });
});
