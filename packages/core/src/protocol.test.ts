import { describe, expect, it } from "vitest";
import { endsTurn, parseAdapterLine } from "./protocol.ts";

describe("parseAdapterLine", () => {
  it("parses each message type", () => {
    expect(parseAdapterLine('{"type":"agent","text":"Which order?"}')).toEqual({ type: "agent", text: "Which order?" });
    expect(parseAdapterLine('{"type":"step","name":"lookup_order","detail":{"id":7}}')).toEqual({ type: "step", name: "lookup_order", detail: { id: 7 } });
    expect(parseAdapterLine('{"type":"waiting"}')).toEqual({ type: "waiting" });
  });

  it("returns null for non-protocol lines instead of throwing", () => {
    expect(parseAdapterLine("plain log output")).toBeNull();
    expect(parseAdapterLine('{"type":"shout","text":"x"}')).toBeNull();
    expect(parseAdapterLine('{"type":"agent"}')).toBeNull();
  });
});

describe("endsTurn", () => {
  it("is true only for waiting, done and error", () => {
    expect(endsTurn({ type: "waiting" })).toBe(true);
    expect(endsTurn({ type: "done" })).toBe(true);
    expect(endsTurn({ type: "error", message: "boom" })).toBe(true);
    expect(endsTurn({ type: "agent", text: "hi" })).toBe(false);
  });
});
