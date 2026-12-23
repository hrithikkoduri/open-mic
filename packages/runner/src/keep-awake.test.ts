import { describe, expect, it } from "vitest";
import { busyBecause, QUIET_MS } from "./keep-awake.ts";

describe("busyBecause", () => {
  const now = 1_000_000_000;
  it("stays awake while a round runs, however quiet Claude Code is", () => {
    expect(busyBecause({ now, roundRunning: true })).toBe("a round is running");
  });
  it("stays awake while Claude Code printed something recently", () => {
    expect(busyBecause({ now, roundRunning: false, lastWindowActivity: now - 60_000 })).toBe("Claude Code is working");
  });
  it("lets Runta suspend once everything has been quiet long enough", () => {
    expect(busyBecause({ now, roundRunning: false, lastWindowActivity: now - QUIET_MS - 1 })).toBeUndefined();
    expect(busyBecause({ now, roundRunning: false })).toBeUndefined();
  });
});
