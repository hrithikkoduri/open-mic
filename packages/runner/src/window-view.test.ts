import type { PlaygroundState } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { windowView, type WindowFacts } from "./window-view.ts";

const facts = (f: Partial<WindowFacts>): WindowFacts => ({ auditDone: false, planWritten: false, configWritten: false, where: "your laptop", ...f });
const ready = { playground: "wrong-booking", auditDone: true, planWritten: true, configWritten: true, signedIn: true, missingKeys: [], agentComputer: true, playgroundComputer: true };
const pair = (pass: boolean | undefined, status: "done" | "running" | "queued" = "done", reason?: string) => ({ task_id: "t", persona_id: "p", kind: "core" as const, status, pass, reason });
const state = (rounds: PlaygroundState["rounds"], status: PlaygroundState["status"] = "running"): PlaygroundState => ({
  playground_id: "x",
  status,
  budget: { limit_usd: 10, spent_usd: 2.1, warned: false },
  rounds,
});
const round = (n: number, status: "done" | "running", pairs: ReturnType<typeof pair>[], core_pass_rate: number) => ({ n, status, pairs, core_pass_rate, started_at: "2026-12-08T10:00:00Z", usd: 0 });
const remote = (s: PlaygroundState, stopped = false) => ({ state: s, maxRounds: 4, pairsPerRound: 4, stopped });

describe("windowView", () => {
  it("starts by telling the user what to say in Claude Code", () => {
    expect(windowView(facts({})).move).toMatchObject({ yours: true, text: expect.stringContaining("audit my agent in agent playground") });
    expect(windowView(facts({ auditDone: true }))).toMatchObject({ stage: "Plan", headline: "audit done" });
  });

  it("asks for the sign-in, then the keys, each with the command", () => {
    expect(windowView(facts({ playground: "wrong-booking", signedIn: false })).move).toMatchObject({ yours: true, command: "apl login" });
    expect(windowView(facts({ playground: "wrong-booking", signedIn: true })).move.yours).toBe(false);
    // as soon as agent-playground.yaml exists, while the plan is still being written
    expect(windowView(facts({ ...ready, planWritten: false, missingKeys: ["parasail"], agentComputer: false, playgroundComputer: false }))).toMatchObject({
      stage: "Keys",
      move: { yours: true, command: "apl keys", text: expect.stringContaining("parasail") },
    });
  });

  it("waits while the agent computer is set up, then asks for the hand-off", () => {
    expect(windowView(facts({ ...ready, agentComputer: false, playgroundComputer: false }))).toMatchObject({ stage: "Agent computer", move: { yours: false } });
    expect(windowView(facts({ ...ready, remote: remote(state([])) }))).toMatchObject({ stage: "Rounds", move: { yours: true, command: "press c" } });
  });

  it("shows a running round's pairs, the pass rate since round 1, and the last round's failures", () => {
    const r1 = round(1, "done", [pair(true), pair(false, "done", "Cancelled PA441 instead of LL0EZ6. Then gave up.")], 0.42);
    const r2 = round(2, "running", [pair(true), pair(true), pair(undefined, "running"), pair(undefined, "queued")], 0.7);
    const v = windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r1, r2])) }));
    expect(v).toMatchObject({ stage: "Rounds", headline: "round 2 of 4", progress: { done: 2, total: 4 }, metric: { value: "42% → 70%", up: true } });
    const fixing = windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r1])) }));
    expect(fixing).toMatchObject({ move: { text: "Nothing. Claude Code is fixing what round 1 found." }, failures: ["Cancelled PA441 instead of LL0EZ6."] });
  });

  it("moves to the PR when the rounds stop", () => {
    const r = round(3, "done", [], 0.92);
    expect(windowView(facts({ ...ready, where: "the playground computer", remote: remote(state([r]), true) }))).toMatchObject({ stage: "PR", headline: "1 round · $2.10" });
  });
});
