import { describe, expect, it } from "vitest";
import { flowMap } from "./panel-map.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));

describe("flowMap", () => {
  it("draws the laptop, Runta's two computers and GitHub, in order, with the two moves numbered", () => {
    const text = plain(flowMap(96, "your laptop")).join("\n");
    const order = [
      "YOUR LAPTOP",
      "▼ 4 Claude Code moves, with this conversation",
      "RUNTA",
      "PLAYGROUND COMPUTER",
      "each test: one conversation",
      "AGENT COMPUTER · locked down",
      "▼ 5 the fixes and a report",
      "GITHUB",
      "A round",
    ];
    const at = order.map((o) => text.indexOf(o));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).toContain('That is the "Bypass Permissions" question: say yes');
    expect(text).toContain("Runta adds your key on the way out");
  });

  it("keeps every line of every box inside its frame, at any pane width", () => {
    for (const width of [58, 66, 80, 96, 120]) {
      const lines = plain(flowMap(width, "your laptop"));
      const frame = lines.filter((l) => /^  [┌└╔╚│║]/.test(l));
      const widths = new Set(frame.map((l) => l.length));
      expect([width, [...widths]]).toEqual([width, [Math.min(width - 4, 78) + 2]]);
      expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(width);
    }
  });

  it("lights the box Claude Code is in", () => {
    expect(plain(flowMap(96, "your laptop")).join("\n")).toContain("● Claude Code is here, beside this panel");
    const moved = plain(flowMap(96, "the playground computer")).join("\n");
    expect(moved).toContain("● Claude Code is here, running the rounds");
    expect(moved).toContain("○ Claude Code started here; this panel stays");
  });
});
