import { describe, expect, it } from "vitest";
import { headerRows, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws AGENT PLAYGROUND in a two-row pixel font", () => {
    expect(pixelWord("AGENT")).toEqual(["█▀█ █▀▀ ██▀ █▀▄ ▀█▀", "█▀█ █▄█ █▄▄ █ █  █"]);
    expect(() => pixelWord("X")).toThrow("no pixel glyph");
  });

  it("puts the mark and title on the left and where Claude Code runs on the right", () => {
    const [top, bottom] = headerRows();
    expect(top).toContain("▗▞");
    expect(top).toContain("CLAUDE CODE ON");
    expect(bottom).toContain("#{@apl_where}");
  });
});
