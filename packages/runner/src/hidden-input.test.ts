import { describe, expect, it } from "vitest";
import { cleanPasted } from "./hidden-input.ts";

describe("cleanPasted", () => {
  it("drops bracketed-paste markers, control characters and surrounding spaces", () => {
    expect(cleanPasted("\x1b[200~sk-proj-abc123\x1b[201~")).toBe("sk-proj-abc123");
    expect(cleanPasted("  sk-proj-abc123\r\n")).toBe("sk-proj-abc123");
  });
});
