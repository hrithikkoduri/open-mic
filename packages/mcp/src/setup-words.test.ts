import { expect, it } from "vitest";
import { setupWords } from "./setup-words.ts";

it("says a setup step in the user's words, and a repo's own command as it is", () => {
  expect(setupWords("lock the network")).toBe("Locking its network");
  expect(setupWords("setup: bun install\n  --frozen-lockfile")).toBe("Running bun install --frozen-lockfile");
  expect(setupWords("start: api")).toBe("Starting api");
  expect(setupWords(`setup: ${"x".repeat(200)}`).length).toBeLessThan(80);
});
