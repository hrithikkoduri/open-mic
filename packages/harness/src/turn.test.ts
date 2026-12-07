import { describe, expect, it } from "vitest";
import { LineQueue } from "./lines.ts";
import { readTurn } from "./turn.ts";

const queue = (...items: string[]) => {
  const q = new LineQueue();
  for (const item of items) q.push(item);
  return q;
};

describe("readTurn", () => {
  it("stops at the message that ends the turn and leaves the rest unread", async () => {
    const source = queue('{"type":"agent","text":"Which order?"}', '{"type":"waiting"}', '{"type":"agent","text":"next turn"}');
    const turn = await readTurn(source, 1000);
    expect(turn.ended).toBe("turn_end");
    expect(turn.messages.map((m) => m.type)).toEqual(["agent", "waiting"]);
    expect(await source.next(0)).toEqual({ kind: "line", line: '{"type":"agent","text":"next turn"}' });
  });

  it("keeps non-protocol lines as logs", async () => {
    const turn = await readTurn(queue("DEBUG loading tools", '{"type":"done"}'), 1000);
    expect(turn.logs).toEqual(["DEBUG loading tools"]);
    expect(turn.ended).toBe("turn_end");
  });

  it("says the adapter exited when output ends mid-turn", async () => {
    const source = queue('{"type":"agent","text":"partial"}');
    source.end();
    expect((await readTurn(source, 1000)).ended).toBe("exited");
  });

  it("times out without losing a line that arrives later", async () => {
    const source = queue('{"type":"agent","text":"thinking"}');
    const turn = await readTurn(source, 50);
    expect(turn.ended).toBe("timeout");
    source.push('{"type":"waiting"}');
    expect(await source.next(0)).toEqual({ kind: "line", line: '{"type":"waiting"}' });
  });
});

describe("LineQueue", () => {
  it("splits raw chunks into lines across writes", async () => {
    const q = new LineQueue();
    q.write('{"type":"ag');
    q.write('ent","text":"hi"}\r\n{"type":');
    q.write('"waiting"}\n');
    expect(await q.next(0)).toEqual({ kind: "line", line: '{"type":"agent","text":"hi"}' });
    expect(await q.next(0)).toEqual({ kind: "line", line: '{"type":"waiting"}' });
  });

  it("wakes a waiting read as soon as a line arrives", async () => {
    const q = new LineQueue();
    setTimeout(() => q.write("late\n"), 20);
    expect(await q.next(1000)).toEqual({ kind: "line", line: "late" });
  });
});
