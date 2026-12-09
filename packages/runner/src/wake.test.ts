import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlaygroundState } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { markWaiting, waitedRecently } from "./state.ts";
import { wakeClaude, wakeLine } from "./wake.ts";

type Round = PlaygroundState["rounds"][number];
const pair = (over: object) => ({ task_id: "t", persona_id: "p", kind: "core", status: "done", ...over });
const round = (over: object = {}) =>
  ({
    n: 1,
    status: "done",
    started_at: "2026-12-09T09:24:00.000Z",
    usd: 2,
    pairs: [pair({ pass: true }), pair({ pass: false }), pair({ pass: false }), pair({ status: "error", error: "harness llm: OpenAI 503" })],
    ...over,
  }) as unknown as Round;
const pg = () => ({ repo: mkdtempSync(join(tmpdir(), "open-mic-wake-")), name: "pg" });

describe("waking Claude Code when a round ends", () => {
  it("says how the round went, with the tests that could not run kept apart from the ones the agent failed", () => {
    expect(wakeLine(round())).toBe("Round 1 has finished: 1 passed, 2 did not, 1 could not run. Call round_status and carry on from what it says.");
    expect(wakeLine(round({ token_saving: true, pairs: [pair({ pass: true })] }))).toContain("The token round has finished: 1 passed, 0 did not.");
    expect(wakeLine(round({ token_saving: true, runta_saving: true, pairs: [pair({ pass: true })] }))).toContain("The token-saving check has finished: 1 passed, 0 did not.");
    expect(wakeLine(round({ status: "stopped" }))).toContain("stopped before it finished");
  });

  it("types into Claude Code only on the playground computer, and only when nobody is waiting in round_status", () => {
    const typed: string[][] = [];
    const tmux = (...args: string[]) => void typed.push(args);
    expect(wakeClaude(pg(), round(), { onPlaygroundComputer: false, waited: false, tmux })).toBe(false);
    expect(wakeClaude(pg(), round(), { onPlaygroundComputer: true, waited: true, tmux })).toBe(false);
    expect(typed).toEqual([]);
    expect(wakeClaude(pg(), round(), { onPlaygroundComputer: true, waited: false, tmux })).toBe(true);
    expect(typed).toEqual([
      ["send-keys", "-t", "open-mic", "-l", wakeLine(round())],
      ["send-keys", "-t", "open-mic", "Enter"],
    ]);
  });

  it("knows someone is waiting from the mark round_status leaves, for twenty seconds", () => {
    const p = pg();
    expect(waitedRecently(p)).toBe(false);
    markWaiting(p);
    expect(waitedRecently(p)).toBe(true);
    expect(waitedRecently(p, 20_000, Date.now() + 30_000)).toBe(false);
  });

  it("does not fail the round when there is no window to type into", () => {
    const tmux = () => {
      throw new Error("no server running");
    };
    expect(wakeClaude(pg(), round(), { onPlaygroundComputer: true, waited: false, tmux })).toBe(false);
  });
});
