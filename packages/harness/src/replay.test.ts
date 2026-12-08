import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SavedRequest } from "./llm-proxy.ts";
import { replay, shortReply } from "./replay.ts";

describe("shortReply", () => {
  it("keeps the input as it was and caps the reply, per API", () => {
    const body = (extra: object) => JSON.stringify({ model: "m", input: [{ role: "user", content: "hi" }], stream: true, stream_options: { include_usage: true }, ...extra });
    expect(JSON.parse(shortReply("openai_responses", body({ max_output_tokens: 900 }), 16))).toEqual({ model: "m", input: [{ role: "user", content: "hi" }], max_output_tokens: 16 });
    expect(JSON.parse(shortReply("openai_chat", body({ max_tokens: 900 }), 16))).toMatchObject({ max_tokens: 16 });
    expect(JSON.parse(shortReply("openai_chat", body({}), 16))).toMatchObject({ max_completion_tokens: 16 });
    expect(JSON.parse(shortReply("anthropic_messages", body({ max_tokens: 4096 }), 16))).toMatchObject({ max_tokens: 16 });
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
    const file = join(mkdtempSync(join(tmpdir(), "apl-replay-")), "requests.jsonl");
    writeFileSync(
      file,
      [saved("req_1", "openai_responses", "api.openai.com", "/v1/responses"), saved("msg_2", "anthropic_messages", "api.anthropic.com", "/v1/messages")].map((r) => JSON.stringify(r)).join("\n") +
        "\n{cut off",
    );
    const sent: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const send = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url, headers: init.headers, body: init.body });
      const usage = url.includes("anthropic") ? { input_tokens: 900, output_tokens: 16 } : { input_tokens: 1200, output_tokens: 16 };
      return new Response(JSON.stringify({ model: "gpt-4.1-mini", usage }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;

    const results = await replay(file, ["req_1", "msg_2", "missing"], 16, send);
    expect(sent.map((s) => s.url)).toEqual(["https://api.openai.com/v1/responses", "https://api.anthropic.com/v1/messages"]);
    expect(sent[0].headers.authorization).toBe("Bearer stub");
    expect(sent[1].headers).toMatchObject({ "x-api-key": "stub", "anthropic-version": "2023-06-01" });
    expect(JSON.parse(sent[0].body)).toEqual({ model: "gpt-4.1-mini", input: "long tool output", max_output_tokens: 16 });
    expect(results[0]).toMatchObject({ id: "req_1", status: 200, usage: { input_tokens: 1200, output_tokens: 16 } });
    expect(results[1]).toMatchObject({ id: "msg_2", usage: { input_tokens: 900 } });
    expect(results[2]).toEqual({ id: "missing", status: 0, note: "request not saved" });
  });
});
