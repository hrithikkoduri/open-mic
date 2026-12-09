import { describe, expect, it } from "vitest";
import { clip } from "./panel-clip.ts";

describe("clip", () => {
  it("cuts a line to the pane's width, colour codes not counted", () => {
    expect(clip("abcdef", 4)).toBe("abc\x1b[0m");
    expect(clip("\x1b[1mab\x1b[22mcd", 10)).toBe("\x1b[1mab\x1b[22mcd");
    expect(clip("\x1b[1mabcdef\x1b[22m", 3).replace(/\x1b\[[0-9;]*m/g, "")).toBe("ab");
  });
});
