import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pickFault, startFakeService, type FakeService } from "./fake-service.ts";
import { Recordings, requestId } from "./recordings.ts";
import { llmCaller } from "./llm-call.ts";
import { llmReplyWriter, parseReply, replyPrompt, type ReplyWriter } from "./reply-writer.ts";

const orders = {
  name: "orders",
  about: "Order lookup for an online shop",
  reply_format: '{"id":"123","status":"shipped","items":[...]}',
  pinned_replies: [{ method: "GET" as const, path: "/health", status: 200, body: { ok: true } }],
};
const file = () => join(mkdtempSync(join(tmpdir(), "open-mic-rec-")), "recorded-replies.json");
let fake: FakeService | undefined;
afterEach(() => fake?.close());

const start = async (writeReply: ReplyWriter, recordings = new Recordings(file())) => {
  fake = await startFakeService({ port: 0, recordings, writeReply });
  fake.setTask({ task_id: "where-is-my-order", briefs: [orders], facts: { orders: "order 123 exists and has shipped" } });
  return fake;
};

describe("fake service", () => {
  it("makes calls fail on purpose at the plan's rate, with the kinds it allows, and logs each as a fault", async () => {
    const writer = vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123" } }));
    // each call draws twice when it faults: whether (below the rate), then which kind
    const rolls = [0.05, 0, 0.05, 0.3, 0.05, 0.5, 0.05, 0.99, 0.9];
    fake = await startFakeService({ port: 0, recordings: new Recordings(file()), writeReply: writer, random: () => rolls.shift() ?? 1, slowMs: 5 });
    fake.setTask({ task_id: "where-is-my-order", briefs: [orders], facts: {}, faults: { rate: 0.1, kinds: ["down", "malformed", "rate_limited"], refused: ["orders"] } });
    const ask = () => fetch(`${fake!.url}/orders/orders/123`);
    const down = await ask();
    expect([down.status, await down.json()]).toEqual([503, { error: "service unavailable" }]);
    const malformed = await ask();
    expect(malformed.status).toBe(200);
    await expect(malformed.json()).rejects.toThrow();
    const limited = await ask();
    expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "30"]);
    expect((await ask()).status).toBe(403); // refused: only because this service is on the list
    expect((await ask()).status).toBe(200); // above the rate: answered as usual
    expect(fake.calls().map((c) => [c.answered_by, c.fault, c.status])).toEqual([
      ["fault", "down", 503],
      ["fault", "malformed", 200],
      ["fault", "rate_limited", 429],
      ["fault", "forbidden", 403],
      ["llm", undefined, 200],
    ]);
    expect(writer).toHaveBeenCalledTimes(1);
  });

  it("sends a text reply as text: a page from the simulated web is HTML, not a JSON string", async () => {
    const web = { name: "web", about: "The public web: returns the page at the given url", reply_format: "the page as simple HTML or text", pinned_replies: [] };
    const pages = ["<html><body><h1>United Rentals reports 2024 results</h1></body></html>", "Revenue was 15.35B in 2024."];
    fake = await startFakeService({ port: 0, recordings: new Recordings(file()), writeReply: async () => ({ status: 200, body: pages.shift() }) });
    fake.setTask({ task_id: "which-united", briefs: [web], facts: { web: "United Rentals 2024 revenue 15.35B" } });
    const html = await fetch(`${fake.url}/web/?url=${encodeURIComponent("https://investors.unitedrentals.com/results")}`);
    expect([html.status, html.headers.get("content-type"), await html.text()]).toEqual([200, "text/html; charset=utf-8", "<html><body><h1>United Rentals reports 2024 results</h1></body></html>"]);
    const text = await fetch(`${fake.url}/web/?url=${encodeURIComponent("https://example.com/notes.txt")}`);
    expect([text.headers.get("content-type"), await text.text()]).toEqual(["text/plain; charset=utf-8", "Revenue was 15.35B in 2024."]);
    expect(fake.calls().map((c) => [c.service, c.path.slice(0, 12), c.answered_by])).toEqual([
      ["web", "/?url=https%", "llm"],
      ["web", "/?url=https%", "llm"],
    ]);
  });

  it("answers a slow call properly, late, and never refuses a service that isn't on the list", async () => {
    const writer = vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123" } }));
    fake = await startFakeService({ port: 0, recordings: new Recordings(file()), writeReply: writer, random: () => 0, slowMs: 30 });
    fake.setTask({ task_id: "where-is-my-order", briefs: [orders], facts: {}, faults: { rate: 1, kinds: ["slow"], refused: ["billing"] } });
    const t = Date.now();
    const res = await fetch(`${fake.url}/orders/orders/123`);
    expect([res.status, await res.json()]).toEqual([200, { id: "123" }]);
    expect(Date.now() - t).toBeGreaterThanOrEqual(25);
    expect(fake.calls()[0]).toMatchObject({ answered_by: "llm", fault: "slow" });
    expect(pickFault({ rate: 1, kinds: [], refused: ["billing"] }, "orders", () => 0)).toBeUndefined();
    expect(pickFault(undefined, "orders", () => 0)).toBeUndefined();
  });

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

  it("keeps what each call sent and what it was told, cut short, so the user can read it", async () => {
    const long = "x".repeat(2500);
    const f = await start(vi.fn<ReplyWriter>(async () => ({ status: 200, body: { id: "123", note: long } })));
    await fetch(`${f.url}/orders/health`);
    await fetch(`${f.url}/orders/orders`, { method: "POST", body: JSON.stringify({ item: "kettle" }) });
    const [health, order] = f.calls();
    expect(health).toMatchObject({ answered_by: "pinned", answered: '{"ok":true}' });
    expect(health.asked).toBeUndefined();
    expect(order.asked).toBe('{"item":"kettle"}');
    expect(order.answered).toMatch(/^\{"id":"123","note":"x+… \(\d+ more characters\)$/);
    expect(order.answered!.length).toBeLessThan(2100);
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

  const answering = (...texts: string[]) => {
    let n = 0;
    return vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: texts[Math.min(n++, texts.length - 1)] }] }] }), { headers: { "x-request-id": `req_${n}` } }),
    );
  };
  const write = (fetchFn: typeof fetch) => llmReplyWriter({ model: "gpt-5.4-mini", call: llmCaller({ kind: "openai" }, { fetchFn }) })({ brief: orders, method: "GET", path: "/orders/123", body: "" });

  it("writes the reply with the playground's LLM (a stub key) and returns status, body and the provider request id", async () => {
    const fetchFn = answering(JSON.stringify({ status: 200, body: { id: "123", note: 'she said "shipped"' } }));
    expect(await write(fetchFn)).toEqual({ status: 200, body: { id: "123", note: 'she said "shipped"' }, provider_request_id: "req_1" });
    const [, init] = fetchFn.mock.calls[0];
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer stub");
    // the body is JSON in the answer itself (JSON mode), not a string holding JSON
    expect(JSON.parse(init!.body as string)).toMatchObject({ model: "gpt-5.4-mini", text: { format: { type: "json_object" } } });
  });

  it("reads the status and body out of the answer", () => {
    expect(parseReply('{"status":404,"body":{"error":"no such order"}}')).toEqual({ status: 404, body: { error: "no such order" } });
    expect(parseReply('Here it is:\n{"status":200,"body":[1,2]}')).toEqual({ status: 200, body: [1, 2] }); // text around the object is dropped
    expect(parseReply('{"status":200,"body":"{\\"id\\":1}"}')).toEqual({ status: 200, body: { id: 1 } }); // JSON in a string after all, and valid: unwrapped
    expect(parseReply('{"status":200,"body":"plain text"}')).toEqual({ status: 200, body: "plain text" });
    expect(() => parseReply('{"body":{}}')).toThrow("no HTTP status");
    expect(() => parseReply('{"status":200,"body":{"a":"b" "c"}}')).toThrow();
  });

  it("asks once more when the answer can't be read, and gives up after the second", async () => {
    const twice = answering('{"status":200,"body":{"quote":"he said "hi""}}', JSON.stringify({ status: 200, body: { quote: 'he said "hi"' } }));
    expect(await write(twice)).toMatchObject({ status: 200, body: { quote: 'he said "hi"' } });
    expect(twice).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(JSON.parse(twice.mock.calls[1][1]!.body as string).input)).toContain("That could not be read");
    const never = answering("not json at all");
    await expect(write(never)).rejects.toThrow("reply writer:");
    expect(never).toHaveBeenCalledTimes(2);
  });
});
