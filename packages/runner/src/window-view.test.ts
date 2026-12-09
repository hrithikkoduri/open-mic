import type { PlaygroundState } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { windowView, type WindowFacts } from "./window-view.ts";

const facts = (f: Partial<WindowFacts>): WindowFacts => ({ auditDone: false, planWritten: false, configWritten: false, where: "your laptop", ...f });
const ready = { playground: "wrong-booking", auditDone: true, planWritten: true, configWritten: true, signedIn: true, missingKeys: [], agentComputer: true, playgroundComputer: true };
const pair = (pass: boolean | undefined, status: "done" | "running" | "queued" = "done", reason?: string) => ({ task_id: "t", persona_id: "p", kind: "core" as const, status, pass, reason });
const round = (n: number, status: "done" | "running", pairs: ReturnType<typeof pair>[], core_pass_rate: number) => ({ n, status, pairs, core_pass_rate, started_at: "2026-12-08T10:00:00Z", usd: 0 });
const state = (rounds: PlaygroundState["rounds"], status: PlaygroundState["status"] = "running"): PlaygroundState => ({
  playground_id: "x",
  status,
  budget: { limit_usd: 10, spent_usd: 2.1, warned: false },
  rounds,
});
const remote = (s: PlaygroundState, stopped = false) => ({ state: s, pairsPerRound: 4, stopped, started: true });
const commands = (f: WindowFacts) => windowView(f).todo.map((t) => t.command ?? t.text);

describe("windowView", () => {
  it("starts by pointing at the welcome's question in Claude Code", () => {
    expect(windowView(facts({})).todo).toEqual([{ text: "Answer Claude Code on the left: where to start (the audit is free, no account). In a new folder it first asks whether you trust it" }]);
    expect(windowView(facts({ auditDone: true }))).toMatchObject({ stage: "Plan", headline: "audit done" });
  });

  it("keeps the key listed after signing in, until it is stored", () => {
    expect(commands(facts({ playground: "pg", signedIn: true }))).toEqual(["Add the key for your agent's LLM, once Claude Code finds which"]);
    expect(commands(facts({ playground: "pg", signedIn: true, configWritten: true }))).toEqual(["open-mic keys"]);
    expect(commands(facts({ playground: "pg", signedIn: true, configWritten: true, missingKeys: [] }))).toEqual([]);
  });

  it("lists signing in and the key together while both are pending", () => {
    expect(commands(facts({ playground: "pg", signedIn: false }))).toEqual(["open-mic login", "Add the key for your agent's LLM, once Claude Code finds which"]);
    expect(commands(facts({ playground: "pg", signedIn: false, configWritten: true }))).toEqual(["open-mic login", "open-mic keys"]);
    expect(windowView(facts({ ...ready, missingKeys: ["parasail"], planWritten: false, agentComputer: false, playgroundComputer: false }))).toMatchObject({
      stage: "Keys",
      todo: [{ text: "Add the key for parasail", command: "open-mic keys" }],
    });
  });

  it("says what Claude Code is doing when nothing is the user's", () => {
    expect(windowView(facts({ playground: "pg", signedIn: true, configWritten: true, missingKeys: [] }))).toMatchObject({
      todo: [],
      waiting: "Claude Code is reading your agent and writing the plan.",
    });
    expect(windowView(facts({ ...ready, agentComputer: false, playgroundComputer: false }))).toMatchObject({ stage: "Runta", todo: [] });
  });

  it("offers going back to the playground computer only when reopened on the laptop", () => {
    expect(windowView(facts({ ...ready, remote: remote(state([])) }))).toMatchObject({ stage: "Runta", todo: [{ command: "press c" }] });
    expect(windowView(facts({ ...ready })).todo).toEqual([]); // just created: the window moves Claude Code there by itself
    expect(windowView(facts({ ...ready, remote: { ...remote(state([])), started: false } })).todo).toEqual([]); // up, but Claude Code never moved there
  });

  it("after the move, says to log in once until Claude Code there shows it's working", () => {
    const moved = { ...ready, where: "the playground computer" as const, movedAt: "2026-12-08T10:00:00Z" };
    expect(windowView(facts(moved)).todo.map((t) => t.text)).toEqual(['Claude Code warns about "Bypass Permissions mode": choose Yes, I accept', "If it asks you to log in, type /login"]);
    expect(windowView(facts(moved)).todo[0].why).toMatch("holds no keys");
    expect(windowView(facts({ ...moved, activity: { now: "Installing your agent", at: "2026-12-08T10:01:00Z" } })).todo).toEqual([]);
  });

  it("lists a move Claude Code says is the user's", () => {
    const move = { text: "Answer Claude Code's question on the left: start the first run?", why: "it waits for you", at: "2026-12-08T10:00:00Z" };
    expect(windowView(facts({ ...ready, agentMove: move })).todo).toEqual([{ text: move.text, why: move.why }]);
    expect(windowView(facts({ ...ready, agentMove: move, activity: { now: "Setting up", at: "2026-12-08T10:05:00Z" } })).todo).toEqual([]); // answered since
  });

  it("puts a link the user must open under YOUR MOVE, first", () => {
    const link = { text: "Connect GitHub: pick only o/r", url: "https://dashboard.runta.com/github/authorize?request=x" };
    expect(windowView(facts({ ...ready, activity: { now: "Waiting for you", link, at: "2026-12-08T10:00:00Z" } })).todo[0]).toEqual({ text: link.text, command: "open link", url: link.url });
  });

  it("says the window can be closed once the work runs on the playground computer", () => {
    expect(windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([])) })).closable).toBe(true);
    expect(windowView(facts({ ...ready })).closable).toBe(false);
  });

  it("shows what is happening now and why", () => {
    expect(windowView(facts({ ...ready, activity: { now: "Reading your agent", why: "to find what to test", at: "2026-12-08T10:00:00Z" } })).now).toMatchObject({ now: "Reading your agent" });
  });

  it("shows a running round's pairs and the pass rate since round 1", () => {
    const r1 = round(1, "done", [pair(true), pair(false, "done", "Cancelled PA441.")], 0.42);
    const r2 = round(2, "running", [pair(true), pair(true), pair(undefined, "running"), pair(undefined, "queued")], 0.7);
    const v = windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r1, r2])) }));
    expect(v).toMatchObject({ stage: "Rounds", headline: "round 2 · $2.10 of $10", todo: [], progress: { done: 2, total: 4 }, metric: { value: "42% → 70%", up: true } });
    expect(windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r1])) })).waiting).toBe("Claude Code is fixing what round 1 found.");
  });

  it("puts Claude Code's question under YOUR MOVE when the rounds pause on the budget or no progress", () => {
    const r = round(3, "done", [], 0.6);
    const paused = { ...remote(state([r])), asking: "$1.00 of the $10.00 budget is left, and a round costs about $3.00" };
    expect(windowView(facts({ ...ready, where: "the playground computer", remote: paused })).todo).toEqual([
      { text: "Answer Claude Code: $1.00 of the $10.00 budget is left, and a round costs about $3.00. Keep going or stop?" },
    ]);
  });

  it("moves to the PR when the rounds stop", () => {
    const r = round(3, "done", [], 0.92);
    expect(windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r]), true) }))).toMatchObject({ stage: "PR", headline: "1 round · $2.10", todo: [] });
  });
});
