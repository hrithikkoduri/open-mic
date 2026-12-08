import { describe, expect, it } from "vitest";
import { askToRun, inWindow } from "./window-note.ts";

describe("window note", () => {
  it("points to the panel in the apl window, and to the user's terminal outside it", () => {
    expect(inWindow({ APL_WINDOW: "1" })).toBe(true);
    expect(askToRun("apl keys", { APL_WINDOW: "1" })).toContain('"Your move is in the panel on the right: click it and press Enter."');
    expect(askToRun("apl keys", { APL_WINDOW: "1" })).not.toContain("their own terminal");
    expect(askToRun("apl keys", {})).toBe("ask the user to run `apl keys` in their own terminal");
  });
});
