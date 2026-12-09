import { describe, expect, it } from "vitest";
import { animatedBox } from "./panel-box.ts";

const plain = (l: string) => l.replace(/\x1b\[[0-9;]*m/g, "");
const mark = (s: string) => `[${s}]`;

describe("animatedBox", () => {
  it("draws a closed box with the label in its top border, every row the same width", () => {
    const box = animatedBox(
      ["hello"],
      20,
      " NOW ",
      (s) => s,
      (s) => s,
      0,
    ).map(plain);
    expect(box[0].startsWith("╭─ NOW ─")).toBe(true);
    expect(box[1]).toBe("│ hello            │");
    expect(box[2]).toBe("╰" + "─".repeat(18) + "╯");
    expect(new Set(box.map((l) => l.length)).size).toBe(1);
  });

  it("moves the accent segment around the border as the tick grows", () => {
    const lit = (tick: number) =>
      animatedBox(["a", "b"], 20, " X ", (s) => s, mark, tick)
        .join("\n")
        .indexOf("[");
    expect(lit(0)).not.toBe(lit(5));
  });
});
