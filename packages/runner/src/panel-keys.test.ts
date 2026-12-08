import { describe, expect, it } from "vitest";
import { mouseOf, splitKeys } from "./panel-keys.ts";

describe("panel input", () => {
  it("splits keys that arrive together", () => {
    expect(splitKeys("\x1b[B\x1b[B\r")).toEqual(["\x1b[B", "\x1b[B", "\r"]);
    expect(splitKeys("jk\x1b[5~\x1b")).toEqual(["j", "k", "\x1b[5~", "\x1b"]);
    expect(splitKeys("\x1b[<0;12;7M\x1b[<0;12;7m")).toEqual(["\x1b[<0;12;7M", "\x1b[<0;12;7m"]);
  });

  it("reads a click, and ignores the release", () => {
    expect(mouseOf("\x1b[<0;12;7M")).toEqual({ button: 0, x: 12, y: 7 });
    expect(mouseOf("\x1b[<0;12;7m")).toBeUndefined();
  });
});
