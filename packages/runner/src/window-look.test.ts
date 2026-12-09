import { describe, expect, it } from "vitest";
import { CLAUDE_MIN_COLUMNS, headerRows, PANE_TITLES, panelColumns, pixelWord } from "./window-look.ts";

describe("the window's look", () => {
  it("draws OPEN MIC in a pixel font, centred in the header's five rows", () => {
    expect(pixelWord("OPEN")).toHaveLength(5); // ten pixel rows: one empty, seven of letters, two empty
    expect(pixelWord("OPEN").map((r) => r.length)).toEqual([23, 23, 23, 23, 23]); // every row the same width, so nothing after it shifts
    expect(pixelWord("MIC").map((r) => r.length)).toEqual([15, 15, 15, 15, 15]); // I is three wide
    expect(pixelWord("OPEN")[4].trim()).toBe(""); // nothing touches the pane titles below
    expect(() => pixelWord("X")).toThrow("no pixel glyph");
  });

  it("puts the mark and title on the left and where Claude Code runs on the right", () => {
    const [first, second, third, fourth, last] = headerRows();
    expect(first).toContain("#[fg=colour255]▄▄▄"); // the top of the microphone's head
    expect(first).toContain("#[fg=colour203]▄▄"); // the live light, half in each of the first two rows
    expect(second).toContain("#[fg=colour203]▀▀");
    expect(third).toContain("#[bg=colour247]▀#[bg=colour235]"); // the head sitting in its cradle: half of each
    expect(fourth).toContain("#[fg=colour247]▄▄█▄▄"); // its stem and foot, level with the foot of the letters
    expect(first).not.toContain("CLAUDE CODE ON"); // the three lines on the right sit in the middle three rows
    expect(second).toContain("CLAUDE CODE ON");
    expect(third).toContain("#{@open_mic_where}");
    expect(fourth).toContain("#{@open_mic_title}");
    expect(last).not.toContain("#{@open_mic");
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
