import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { PlaygroundEntry } from "@open-mic/runta";
import { sessionChoices } from "./session-picker.ts";
import { thereOf } from "./window.ts";

const repo = mkdtempSync(join(tmpdir(), "open-mic-window-"));
const entry = (more: Partial<PlaygroundEntry>): PlaygroundEntry => ({ playground: "refunds", repo_slug: "agent", repo_hash: "8fd947", runtime_id: "1", computer: "c", computer_state: "running", ...more });

it("moves to a computer that was just set up, before the agent has ever started there", () => {
  const fresh = [entry({ claude_started: false })];
  expect(sessionChoices(["refunds"], fresh, () => "").map((c) => c.kind)).toEqual(["laptop", "new"]); // the list can't say so yet
  expect(thereOf(repo, "refunds", "claude", fresh)).toMatchObject({ where: "the playground computer", title: "refunds" });
});

it("says why it can't move", () => {
  expect(() => thereOf(repo, "refunds", "claude", [])).toThrow("couldn't find refunds's computer on Runta");
  expect(() => thereOf(repo, "refunds", "claude", [entry({ computer_state: "shutdown", stopped_why: "credit used up" })])).toThrow("was shut down: credit used up");
});
