import { describe, expect, it } from "vitest";
import { askToRun, inWindow } from "./window-note.ts";

describe("window note", () => {
  it("points to the panel in the openmic window, and to the user's terminal outside it", () => {
    expect(inWindow({ OPENMIC_WINDOW: "1" })).toBe(true);
    expect(askToRun("openmic keys", { OPENMIC_WINDOW: "1" })).toContain('"Your move is in the panel on the right: click it and press Enter."');
    expect(askToRun("openmic keys", { OPENMIC_WINDOW: "1" })).not.toContain("their own terminal");
    expect(askToRun("openmic keys", {})).toBe("ask the user to run `openmic keys` in their own terminal");
  });
});
