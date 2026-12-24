import { describe, expect, it } from "vitest";
import { createRelay } from "./relay.ts";

const request = { model: "haiku", instructions: "Be the shop", input: [{ role: "user" as const, content: "GET /orders/1" }], max_output_tokens: 100 };

describe("the relay", () => {
  it("hands a question to whoever fetches, and the answer back to the asker", async () => {
    const relay = createRelay();
    const waiting = relay.fetch(1000); // fetching before anything is asked
    const asked = relay.ask(request);
    const [first] = await waiting;
    expect(first.request.instructions).toBe("Be the shop");
    expect(await relay.fetch(1)).toEqual([]); // fetched once only
    expect(relay.answer(first.id, { text: "{}" })).toBe(true);
    expect((await asked).text).toBe("{}");
    expect(relay.answer(first.id, { text: "again" })).toBe(false);
  });

  it("tells the asker why there is no answer, or that nobody came", async () => {
    const relay = createRelay(20);
    const refused = relay.ask(request);
    const [a] = await relay.fetch(10);
    relay.answer(a.id, { error: "signed out" });
    await expect(refused).rejects.toThrow("signed out");
    await expect(relay.ask(request)).rejects.toThrow("nobody answered");
    expect(await relay.fetch(1)).toEqual([]); // it gave up: nothing to fetch
  });
});
