import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startFakeService, type FakeService } from "./fake-service.ts";
import { Recordings, requestId } from "./recordings.ts";
import { llmCaller } from "./llm-call.ts";
import { llmReplyWriter, replyPrompt, type ReplyWriter } from "./reply-writer.ts";

const orders = {
  name: "orders",
  about: "Order lookup for an online shop",
  reply_format: '{"id":"123","status":"shipped","items":[...]}',
  pinned_replies: [{ method: "GET" as const, path: "/health", status: 200, body: { ok: true } }],
};
const file = () => join(mkdtempSync(join(tmpdir(), "apl-rec-")), "recorded-replies.json");
let fake: FakeService | undefined;
afterEach(() => fake?.close());

const start = async (writeReply: ReplyWriter, recordings = new Recordings(file())) => {
  fake = await startFakeService({ port: 0, recordings, writeReply });
  fake.setTask({ task_id: "where-is-my-order", briefs: [orders], facts: { orders: "order 123 exists and has shipped" } });
  return fake;
};

describe("fake service", () => {
  it("writes a recorded reply anew for the share the plan's variation asks for, and keeps the new one", async () => {
    let n = 0;
    const writer = vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123", eta_days: ++n } }));
    const rolls = [0.9, 0.2]; // above the variation: replay; below it: write anew
    fake = await startFakeService({ port: 0, recordings: new Recordings(file()), writeReply: writer, random: () => rolls.shift() ?? 1 });
    fake.setTask({ task_id: "where-is-my-order", briefs: [orders], facts: { orders: "order 123 exists and has shipped" }, variation: 0.5 });
    const ask = async () => (await fetch(`${fake!.url}/orders/orders/123`)).json();
    expect(await ask()).toEqual({ id: "123", eta_days: 1 }); // first time: written
    expect(await ask()).toEqual({ id: "123", eta_days: 1 }); // replayed
    expect(await ask()).toEqual({ id: "123", eta_days: 2 }); // written anew
    expect(await ask()).toEqual({ id: "123", eta_days: 2 }); // the new reply is now the recorded one
    expect(writer.mock.calls.map(([r]) => r.vary)).toEqual([undefined, true]);
    expect(fake.calls().map((c) => c.answered_by)).toEqual(["llm", "recorded", "llm", "recorded"]);
    expect(replyPrompt({ brief: orders, method: "GET", path: "/orders/123", body: "", vary: true })).toContain("Write a different realistic reply this time");
  });

  it("answers with the LLM the first time, then replays the recorded reply", async () => {
    const writer = vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123", status: "shipped" }, provider_request_id: "req_1" }));
    const f = await start(writer);
    const first = await fetch(`${f.url}/orders/orders/123`);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ id: "123", status: "shipped" });
    const second = await fetch(`${f.url}/orders/orders/123`);
    expect(await second.json()).toEqual({ id: "123", status: "shipped" });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(writer.mock.calls[0][0]).toMatchObject({ facts: "order 123 exists and has shipped", method: "GET", path: "/orders/123" });
    expect(f.calls().map((c) => [c.answered_by, c.provider_request_id])).toEqual([
      ["llm", "req_1"],
      ["recorded", undefined],
    ]);
  });

  it("keeps recordings across restarts, so a later round gets the same reply", async () => {
    const path = file();
    await start(async () => ({ status: 404, body: { error: "not found" } }), new Recordings(path));
    await fetch(`${fake!.url}/orders/orders/999`);
    await fake!.close();
    const never = vi.fn<ReplyWriter>();
    const f = await start(never, new Recordings(path));
    const res = await fetch(`${f.url}/orders/orders/999`);
    expect(res.status).toBe(404);
    expect(never).not.toHaveBeenCalled();
  });

  it("serves a pinned reply without asking the LLM", async () => {
    const never = vi.fn<ReplyWriter>();
    const f = await start(never);
    expect(await (await fetch(`${f.url}/orders/health`)).json()).toEqual({ ok: true });
    expect(f.calls()[0].answered_by).toBe("pinned");
    expect(never).not.toHaveBeenCalled();
  });

  it("answers 501 for a service with no brief, and logs it", async () => {
    const f = await start(vi.fn<ReplyWriter>());
    const res = await fetch(`${f.url}/payments/charge`, { method: "POST", body: "{}" });
    expect(res.status).toBe(501);
    expect(f.calls()[0]).toMatchObject({ service: "payments", method: "POST", path: "/charge", answered_by: "no_brief", status: 501 });
  });

  it("answers 502 when the LLM fails, and doesn't record it", async () => {
    const recordings = new Recordings(file());
    const f = await start(async () => Promise.reject(new Error("quota")), recordings);
    expect((await fetch(`${f.url}/orders/orders/1`)).status).toBe(502);
    expect(recordings.get({ task_id: "where-is-my-order", service: "orders", method: "GET", path: "/orders/1", body: "" })).toBeUndefined();
  });

  it("clears the call log when the task changes", async () => {
    const f = await start(async () => ({ status: 200, body: {} }));
    await fetch(`${f.url}/orders/x`);
    f.setTask({ task_id: "other", briefs: [orders], facts: {} });
    expect(f.calls()).toEqual([]);
  });
});

describe("recordings", () => {
  it("treats JSON bodies with reordered keys as the same request", () => {
    const k = { task_id: "t", service: "s", method: "post", path: "/p" };
    expect(requestId({ ...k, body: '{"a":1,"b":[{"y":2,"x":1}]}' })).toBe(requestId({ ...k, method: "POST", body: '{ "b": [{"x":1,"y":2}], "a": 1 }' }));
    expect(requestId({ ...k, body: '{"a":1}' })).not.toBe(requestId({ ...k, body: '{"a":2}' }));
  });
});

describe("reply writer", () => {
  it("puts the brief, the task's facts and the request in the prompt", () => {
    const prompt = replyPrompt({ brief: orders, facts: "order 123 has shipped", method: "GET", path: "/orders/123", body: "" });
    expect(prompt).toContain("Order lookup for an online shop");
    expect(prompt).toContain("order 123 has shipped");
    expect(prompt).toContain("GET /orders/123");
  });

  it("writes the reply with the playground's LLM (a stub key) and returns status, body and the provider request id", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ status: 200, body_json: '{"id":"123"}' }) }] }] }), {
          headers: { "x-request-id": "req_abc" },
        }),
    );
    const reply = await llmReplyWriter({ model: "gpt-5.4-mini", call: llmCaller({ kind: "openai" }, { fetchFn }) })({ brief: orders, method: "GET", path: "/orders/123", body: "" });
    expect(reply).toEqual({ status: 200, body: { id: "123" }, provider_request_id: "req_abc" });
    const [, init] = fetchFn.mock.calls[0];
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer stub");
    expect(JSON.parse(init!.body as string)).toMatchObject({ model: "gpt-5.4-mini", text: { format: { type: "json_schema", strict: true } } });
  });
});
