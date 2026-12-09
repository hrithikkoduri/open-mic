import { describe, expect, it } from "vitest";
import { askToRun, inWindow } from "./window-note.ts";

describe("window note", () => {
  it("points to the panel in the open-mic window, and to the user's terminal outside it", () => {
    expect(inWindow({ OPEN_MIC_WINDOW: "1" })).toBe(true);
    expect(askToRun("open-mic keys", { OPEN_MIC_WINDOW: "1" })).toContain('"Your move is in the panel on the right: click it and press Enter."');
    expect(askToRun("open-mic keys", { OPEN_MIC_WINDOW: "1" })).not.toContain("their own terminal");
    expect(askToRun("open-mic keys", {})).toBe("ask the user to run `open-mic keys` in their own terminal");
  });
});
