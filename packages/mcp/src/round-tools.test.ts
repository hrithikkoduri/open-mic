import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roundsAllowedHere } from "./round-tools.ts";

describe("roundsAllowedHere", () => {
  it("allows rounds only where setup pinned the agent computer (the playground computer), or when a probe says so", () => {
    const pinned = join(mkdtempSync(join(tmpdir(), "openmic-pin-")), "agent-computer.json");
    expect(roundsAllowedHere(pinned, {})).toBe(false);
    expect(roundsAllowedHere(pinned, { OPENMIC_ROUNDS_HERE: "1" })).toBe(true);
    writeFileSync(pinned, "{}");
    expect(roundsAllowedHere(pinned, {})).toBe(true);
  });
});
