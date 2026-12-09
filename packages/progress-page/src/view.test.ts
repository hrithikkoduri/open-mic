import { describe, expect, it } from "vitest";
import type { WatchPair, WatchRun } from "@open-mic/core";
import { follow, ms, prepare, reveal, snapshot, wordStops, type PairView } from "./view.ts";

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

describe("a message writing itself in", () => {
  const upTo = (text: string) => wordStops(text).map((stop) => text.slice(0, stop));

  it("comes in whole words, and ends on the whole text", () => {
    expect(upTo("Revenue was **$15.35B** in 2024.")).toEqual(["Revenue ", "Revenue was ", "Revenue was **$15.35B** ", "Revenue was **$15.35B** in ", "Revenue was **$15.35B** in 2024."]);
    expect(wordStops("")).toEqual([]);
  });

  it("takes a table row or a line of fenced code whole, so a table never grows cell by cell", () => {
    const text = "Two years:\n| Year | Revenue |\n| --- | --- |\n| 2024 | 15.35B |\n```\nnet = a - b\n```";
    expect(upTo(text)).toEqual([
      "Two ",
      "Two years:",
      "Two years:\n| Year | Revenue |\n",
      "Two years:\n| Year | Revenue |\n| --- | --- |\n",
      "Two years:\n| Year | Revenue |\n| --- | --- |\n| 2024 | 15.35B |\n",
      "Two years:\n| Year | Revenue |\n| --- | --- |\n| 2024 | 15.35B |\n```\n",
      "Two years:\n| Year | Revenue |\n| --- | --- |\n| 2024 | 15.35B |\n```\nnet = a - b\n",
      text,
    ]);
  });
});

describe("which test a following page shows", () => {
  const view = (key: string, status: PairView["status"]) => ({ key, status }) as PairView;

  it("stays on a test until it is over, then long enough to read its verdict, then moves on", () => {
    const a = view("1:0", "live");
    const b = view("1:1", "live");
    let f = follow({}, [a, view("1:1", "queued")], a, 0);
    expect(f).toEqual({ key: "1:0", going: true });
    // The next test starts while this one is still going: stay.
    f = follow(f, [a, b], b, 1000);
    expect(f.key).toBe("1:0");
    // It ends: its verdict stays up while the next test is already talking.
    const done = view("1:0", "passed");
    f = follow(f, [done, b], b, 2000);
    expect(f).toEqual({ key: "1:0", endedAt: 2000 });
    expect(follow(f, [done, b], b, 2000 + 8000, 9000).key).toBe("1:0");
    expect(follow(f, [done, b], b, 2000 + 9000, 9000)).toEqual({ key: "1:1", going: true });
  });

  it("doesn't hold a test that was over before the page looked, and stays on the last one", () => {
    const done = view("1:0", "failed");
    const b = view("1:1", "live");
    expect(follow({ key: "1:0" }, [done, b], b, 0).key).toBe("1:1");
    const last = view("1:1", "passed");
    const f = follow({ key: "1:1", going: true }, [done, last], last, 5000);
    expect(follow(f, [done, last], last, 60_000).key).toBe("1:1");
  });
});
