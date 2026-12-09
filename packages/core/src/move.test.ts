import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readMove, writeMove } from "./activity.ts";

describe("the agent's move", () => {
  it("is written, read and cleared", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-move-"));
    expect(readMove(repo)).toBeUndefined();
    writeMove(repo, { text: "Answer Claude Code's question" });
    expect(readMove(repo)).toMatchObject({ text: "Answer Claude Code's question" });
    writeMove(repo, undefined);
    expect(readMove(repo)).toBeUndefined();
  });
});
