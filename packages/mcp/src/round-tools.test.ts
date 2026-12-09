import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roundsAllowedHere } from "./round-tools.ts";

describe("roundsAllowedHere", () => {
  it("allows rounds only where setup pinned the agent computer (the playground computer), or when a probe says so", () => {
    const pinned = join(mkdtempSync(join(tmpdir(), "open-mic-pin-")), "agent-computer.json");
    expect(roundsAllowedHere(pinned, {})).toBe(false);
    expect(roundsAllowedHere(pinned, { OPEN_MIC_ROUNDS_HERE: "1" })).toBe(true);
    writeFileSync(pinned, "{}");
    expect(roundsAllowedHere(pinned, {})).toBe(true);
  });
});
