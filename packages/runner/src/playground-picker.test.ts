import type { PlaygroundEntry } from "@open-mic/runta";
import { describe, expect, it } from "vitest";
import { ago, fit, numbers, rows, sortEntries, statusWords } from "./playground-picker.ts";

const now = Date.parse("2026-12-08T12:00:00Z");
const at = "2026-12-08T11:00:00.000Z";
const entry = (playground: string, repo_hash: string, extra: Partial<PlaygroundEntry> = {}): PlaygroundEntry => ({
  playground,
  repo_slug: repo_hash === "aaaaaa" ? "airline-agent" : "support-bot",
  repo_hash,
  runtime_id: `rt-${playground}`,
  computer: `open-mic-playground-x-${repo_hash}--${playground}`,
  computer_state: "running",
  ...extra,
});
const withRounds = (status: "running" | "fixing" | "over_budget") =>
  entry("wrong-booking", "aaaaaa", {
    last_activity_ms: now - 12 * 60_000,
    state: {
      playground_id: "wrong-booking",
      status,
      budget: { limit_usd: 3, spent_usd: 0.61, warned: false },
      rounds: [
        { n: 1, status: "done", started_at: at, pairs: [], usd: 0.48, core_pass_rate: 0.6, fresh_pass_rate: 0.5 },
        {
          n: 2,
          status: status === "running" ? "running" : "done",
          started_at: at,
          pairs: [
            { task_id: "t", persona_id: "p", kind: "core", status: "done" },
            { task_id: "t2", persona_id: "p", kind: "core", status: "queued" },
          ],
          usd: 0.13,
          ...(status !== "running" && { core_pass_rate: 0.9, fresh_pass_rate: 0.8 }),
        },
      ],
    },
  });

describe("picker rows", () => {
  it("say what each playground is doing", () => {
    expect(statusWords(withRounds("running"))).toBe("round 2 running · 1/2 pairs");
    expect(statusWords(withRounds("fixing"))).toBe("fixing after round 2");
    expect(statusWords(withRounds("over_budget"))).toBe("budget spent");
    expect(statusWords(entry("refunds", "bbbbbb"))).toBe("waiting for its first round");
    expect(statusWords(entry("refunds", "bbbbbb", { computer_state: "paused" }))).toBe("computer paused");
    expect(statusWords(entry("refunds", "bbbbbb", { computer_state: "shutdown" }))).toBe("shut down · starts again when you connect");
  });

  it("give the latest finished round's pass rates and the spend", () => {
    expect(numbers(withRounds("running"))).toBe("core 60% · fresh 50% · $0.61/$3.00");
    expect(numbers(withRounds("fixing"))).toBe("core 90% · fresh 80% · $0.61/$3.00");
  });

  it("line the columns up", () => {
    const lines = rows([withRounds("running"), entry("refunds", "bbbbbb")], now);
    expect(lines[0]).toBe("wrong-booking  airline-agent  round 2 running · 1/2 pairs  core 60% · fresh 50% · $0.61/$3.00  12 min ago");
    expect(lines[1].startsWith("refunds        support-bot    waiting for its first round")).toBe(true);
  });

  it("put this repo's playgrounds first, then the most recently active", () => {
    const sorted = sortEntries([entry("a", "bbbbbb", { last_activity_ms: now }), entry("b", "aaaaaa", { last_activity_ms: 1 }), entry("c", "bbbbbb", { last_activity_ms: now - 1 })], "aaaaaa");
    expect(sorted.map((e) => e.playground)).toEqual(["b", "a", "c"]);
  });

  it("fit the terminal: cut to the width with an ellipsis, colour codes not counted", () => {
    expect(fit("short", 10)).toBe("short");
    expect(fit("wrong-booking   airline-agent", 10)).toBe("wrong-boo…\x1b[0m");
    expect(fit("\x1b[1mwrong-booking\x1b[0m rest", 6)).toBe("\x1b[1mwrong\x1b[0m…\x1b[0m");
  });

  it("say how long ago in plain words", () => {
    expect([ago(now - 5_000, now), ago(now - 5 * 60_000, now), ago(now - 3 * 3_600_000, now), ago(now - 2 * 86_400_000, now), ago(undefined, now)]).toEqual([
      "just now",
      "5 min ago",
      "3 h ago",
      "2 d ago",
      "",
    ]);
  });
});
