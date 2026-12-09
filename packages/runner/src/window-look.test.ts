import { describe, expect, it } from "vitest";
import { headerRows, PANE_TITLES, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws AGENT PLAYGROUND in a two-row pixel font", () => {
    expect(pixelWord("AGENT")).toHaveLength(3); // three text rows
    expect(pixelWord("AGENT")[0].length).toBe(24); // five letters, four wide, one apart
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
