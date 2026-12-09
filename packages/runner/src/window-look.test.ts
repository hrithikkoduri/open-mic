import { describe, expect, it } from "vitest";
import { headerRows, PANE_TITLES, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws AGENT PLAYGROUND in a two-row pixel font", () => {
    expect(pixelWord("AGENT")).toHaveLength(3); // three text rows
    expect(pixelWord("AGENT").map((r) => r.length)).toEqual([24, 24, 24]); // every row the same width, so nothing after it shifts
    expect(() => pixelWord("X")).toThrow("no pixel glyph");
  });

  it("puts the mark and title on the left and where Claude Code runs on the right", () => {
    const [top, middle, bottom] = headerRows();
    expect(middle).toContain("▐▌");
    expect(top).toContain("CLAUDE CODE ON");
    expect(middle).toContain("#{@apl_where}");
    expect(bottom).toContain("#{@apl_title}");
  });

  it("keeps commas out of the pane titles' branches (tmux would end a branch there)", () => {
    const branches = PANE_TITLES.replace(/#\{\?#\{==:#\{pane_index\},\d\},/g, "");
    expect(branches.match(/#\[[^\]]*,[^\]]*\]/g)).toBeNull();
  });
});
