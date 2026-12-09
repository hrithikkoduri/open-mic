import { describe, expect, it } from "vitest";
import { CLAUDE_MIN_COLUMNS, headerRows, PANE_TITLES, panelColumns, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws OPEN MIC in a four-row pixel font", () => {
    expect(pixelWord("OPEN")).toHaveLength(4); // four text rows: seven pixel rows and a blank one
    expect(pixelWord("OPEN").map((r) => r.length)).toEqual([23, 23, 23, 23]); // every row the same width, so nothing after it shifts
    expect(pixelWord("MIC").map((r) => r.length)).toEqual([15, 15, 15, 15]); // I is three wide
    expect(() => pixelWord("X")).toThrow("no pixel glyph");
  });

  it("puts the mark and title on the left and where Claude Code runs on the right", () => {
    const [top, middle, bottom, foot] = headerRows();
    expect(top).toContain("#[fg=colour255]▄███▄"); // the microphone's rounded head
    expect(top).toContain("#[fg=colour203]██"); // the live light
    expect(bottom).toContain("#[bg=colour247]▀#[bg=colour235]"); // the head sitting in its cradle: half of each
    expect(foot).toContain("#[fg=colour247]▄▄█▄▄"); // its stem and foot
    expect(top).toContain("CLAUDE CODE ON");
    expect(middle).toContain("#{@open_mic_where}");
    expect(bottom).toContain("#{@open_mic_title}");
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
