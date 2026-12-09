import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SavedRequest } from "./llm-proxy.ts";
import { plainReply, replay } from "./replay.ts";

describe("plainReply", () => {
  it("asks for a plain reply instead of a stream and changes nothing else", () => {
    const body = { model: "m", input: [{ role: "user", content: "hi" }], max_output_tokens: 900, tools: [{ type: "function", name: "f" }] };
    expect(JSON.parse(plainReply(JSON.stringify({ ...body, stream: true, stream_options: { include_usage: true } })))).toEqual(body);
  });
});

describe("replay", () => {
  const saved = (id: string, api: string, host: string, path: string): SavedRequest => ({
    id,
    at: "2026-12-08T06:00:00.000Z",
    host,
    path,
    api,
    headers: { "content-type": "application/json", ...(api === "anthropic_messages" && { "anthropic-version": "2023-06-01" }) },
    body: JSON.stringify({ model: "gpt-4.1-mini", input: "long tool output", stream: true }),
  });

  it("sends each saved request again with the stub key and returns the provider's counts", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "open-mic-replay-")), "requests.jsonl");
    writeFileSync(
      file,
      [
        saved("req_1", "openai_responses", "api.openai.com", "/v1/responses"),
        saved("msg_2", "anthropic_messages", "api.anthropic.com", "/v1/messages"),
        saved("zero", "openai_responses", "api.openai.com", "/v1/zero"),
      ]
        .map((r) => JSON.stringify(r))
        .join("\n") + "\n{cut off",
    );
    const sent: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const send = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url, headers: init.headers, body: init.body });
      // OpenAI answers an "incomplete" reply with all-zero usage (seen live with max_output_tokens 16).
      const usage = url.includes("zero") ? { input_tokens: 0, output_tokens: 0 } : url.includes("anthropic") ? { input_tokens: 900, output_tokens: 16 } : { input_tokens: 1200, output_tokens: 16 };
      return new Response(JSON.stringify({ model: "gpt-4.1-mini", usage }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;

    const results = await replay(file, ["req_1", "msg_2", "missing", "zero"], send);
    expect(sent.map((s) => s.url)).toEqual(["https://api.openai.com/v1/responses", "https://api.anthropic.com/v1/messages", "https://api.openai.com/v1/zero"]);
    expect(sent[0].headers.authorization).toBe("Bearer stub");
    expect(sent[1].headers).toMatchObject({ "x-api-key": "stub", "anthropic-version": "2023-06-01" });
    expect(JSON.parse(sent[0].body)).toEqual({ model: "gpt-4.1-mini", input: "long tool output" });
    expect(results[0]).toMatchObject({ id: "req_1", status: 200, usage: { input_tokens: 1200, output_tokens: 16 } });
    expect(results[1]).toMatchObject({ id: "msg_2", usage: { input_tokens: 900 } });
    expect(results[2]).toEqual({ id: "missing", status: 0, note: "request not saved" });
    expect(results[3]).toMatchObject({ id: "zero", note: "the reply counted 0 input tokens" });
    expect(results[3].usage).toBeUndefined();
  });
});
