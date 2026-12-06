import { describe, expect, it } from "vitest";
import { readTurn } from "./turn.ts";

async function* lines(...items: string[]) {
  yield* items;
}

describe("readTurn", () => {
  it("stops at the message that ends the turn and leaves the rest unread", async () => {
    const source = lines('{"type":"agent","text":"Which order?"}', '{"type":"waiting"}', '{"type":"agent","text":"next turn"}');
    const turn = await readTurn(source);
    expect(turn.complete).toBe(true);
    expect(turn.messages.map((m) => m.type)).toEqual(["agent", "waiting"]);
    expect((await source.next()).value).toBe('{"type":"agent","text":"next turn"}');
  });

  it("keeps non-protocol lines as logs", async () => {
    const turn = await readTurn(lines("DEBUG loading tools", '{"type":"done"}'));
    expect(turn.logs).toEqual(["DEBUG loading tools"]);
    expect(turn.complete).toBe(true);
  });

  it("marks the turn incomplete when the adapter exits mid-turn", async () => {
    const turn = await readTurn(lines('{"type":"agent","text":"partial"}'));
    expect(turn.complete).toBe(false);
  });
});
