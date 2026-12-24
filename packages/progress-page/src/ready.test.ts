import { describe, expect, it } from "vitest";
import type { ClaudeEvent } from "@open-mic/core";
import { lasted, ready } from "./ready.ts";

const at = (s: number) => new Date(Date.UTC(2026, 11, 23, 6, 0, s)).toISOString();
const tool = (name: string, s: number): ClaudeEvent => ({ at: at(s), where: "playground", kind: "tool", tool: name, title: name });
const states = (events: ClaudeEvent[]) => ready({}, events)?.map((s) => s.state);

describe("getting ready", () => {
  it("shows nothing until the first computer is being set up", () => {
    expect(ready({}, [tool("check_plan", 1)])).toBeUndefined();
  });

  it("moves on as each step starts", () => {
    expect(states([tool("setup_playground_computer", 1)])).toEqual(["now", "next", "next", "next", "next"]);
    const moved: ClaudeEvent = { at: at(5), where: "playground", kind: "moved" };
    expect(states([tool("setup_playground_computer", 1), moved])).toEqual(["done", "now", "next", "next", "next"]);
    expect(states([tool("setup_playground_computer", 1), moved, tool("setup_agent_computer", 6), tool("try_pair", 9)])).toEqual(["done", "done", "now", "next", "next"]);
  });

  it("goes back when a step is run again, and times it from there", () => {
    const steps = ready({}, [tool("setup_agent_computer", 1), tool("try_pair", 9), tool("Edit", 12), tool("setup_agent_computer", 20)])!;
    expect(steps.map((s) => s.state)).toEqual(["done", "now", "next", "next", "next"]);
    expect(steps[1].since).toBe(Date.parse(at(20)));
  });

  it("says what a long step is on, but never an old job's step", () => {
    const activity = { now: "Installing", steps: [{ label: "install Node", done: true }, { label: "running bun install", done: false }], at: at(30) };
    expect(ready({ activity }, [tool("setup_agent_computer", 20)])![1].doing).toBe("Running bun install");
    expect(ready({ activity }, [tool("setup_agent_computer", 90)])![1].doing).toBeUndefined();
    const status: ClaudeEvent = { at: at(95), where: "playground", kind: "status", now: "fixing the adapter" };
    expect(ready({}, [tool("try_pair", 90), status])![2].doing).toBe("Fixing the adapter");
  });
});

it("says how long in plain words", () => {
  expect([0, 52_400, 100_000, 120_000, 3_900_000].map(lasted)).toEqual(["0 s", "52 s", "1 min 40 s", "2 min", "1 h 5 min"]);
});
