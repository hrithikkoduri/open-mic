import { describe, expect, it } from "vitest";
import { CLAUDE_MIN_COLUMNS, headerRows, PANE_TITLES, panelColumns, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws OPEN MIC in a two-row pixel font", () => {
    expect(pixelWord("OPEN")).toHaveLength(3); // three text rows
    expect(pixelWord("OPEN").map((r) => r.length)).toEqual([19, 19, 19]); // every row the same width, so nothing after it shifts
    expect(pixelWord("MIC").map((r) => r.length)).toEqual([14, 14, 14]); // M is five wide, I three
    expect(() => pixelWord("X")).toThrow("no pixel glyph");
  });

  it("puts the mark and title on the left and where Claude Code runs on the right", () => {
    const [top, middle, bottom] = headerRows();
    expect(top).toContain("███"); // the microphone's head
    expect(middle).toContain("▀▄"); // its cradle
    expect(top).toContain("CLAUDE CODE ON");
    expect(middle).toContain("#{@openmic_where}");
    expect(bottom).toContain("#{@openmic_title}");
  });

  it("keeps commas out of the pane titles' branches (tmux would end a branch there)", () => {
    const branches = PANE_TITLES.replace(/#\{\?#\{==:#\{pane_index\},\d\},/g, "");
    expect(branches.match(/#\[[^\]]*,[^\]]*\]/g)).toBeNull();
  });
});

describe("the panel's width", () => {
  it("takes half of a wide window", () => {
    expect(panelColumns(201)).toBe(100);
  });

  it("leaves Claude Code room for its 79-character sign-in link on one line", () => {
    for (const columns of [163, 150, 130, 123]) {
      expect(columns - 1 - panelColumns(columns)).toBeGreaterThanOrEqual(CLAUDE_MIN_COLUMNS);
    }
    expect(panelColumns(163)).toBe(80);
  });

  it("goes back to half when the window is too narrow for both", () => {
    expect(panelColumns(100)).toBe(49);
  });
});
