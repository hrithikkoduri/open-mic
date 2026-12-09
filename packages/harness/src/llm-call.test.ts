import { describe, expect, it, vi } from "vitest";
import { llmCaller } from "./llm-call.ts";

describe("llmCaller", () => {
  it("OpenAI: the Responses API with instructions, input and a strict schema; returns text, usage and the request id", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            model: "gpt-5.4-mini",
            output: [{ content: [{ type: "output_text", text: '{"pass":true}' }] }],
            usage: { input_tokens: 120, output_tokens: 8, input_tokens_details: { cached_tokens: 0 } },
          }),
          {
            headers: { "x-request-id": "req_j" },
          },
        ),
    );
    const r = await llmCaller(
      { kind: "openai" },
      { fetchFn },
    )({
      model: "gpt-5.4-mini",
      instructions: "grade",
      input: [{ role: "user", content: "transcript" }],
      max_output_tokens: 500,
      schema: { name: "verdict", schema: { type: "object" } },
    });
    expect(r).toEqual({
      text: '{"pass":true}',
      model: "gpt-5.4-mini",
      provider_request_id: "req_j",
      usage: { input_tokens: 120, output_tokens: 8, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    });
    const body = JSON.parse(fetchFn.mock.calls[0][1]!.body as string);
    expect(body).toMatchObject({ model: "gpt-5.4-mini", instructions: "grade", text: { format: { type: "json_schema", name: "verdict", strict: true } } });
    expect(fetchFn.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
    expect((fetchFn.mock.calls[0][1]!.headers as Record<string, string>).authorization).toBe("Bearer stub");
  });

  const chatReply = (content: string, headers: Record<string, string> = {}) =>
    new Response(
      JSON.stringify({ id: "gen-1", model: "deepseek-v4.1", choices: [{ message: { content } }], usage: { prompt_tokens: 90, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 10 } } }),
      { headers },
    );
  const call = {
    model: "deepseek-v4.1",
    instructions: "grade",
    input: [{ role: "user" as const, content: "transcript" }],
    max_output_tokens: 500,
    schema: { name: "verdict", schema: { type: "object" } },
  };

  it("OpenAI-compatible: Chat Completions at the endpoint's base URL, with the schema as response_format", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => chatReply('{"pass":true}'));
    const r = await llmCaller({ kind: "openai-compatible", base_url: "https://api.parasail.io/v1" }, { fetchFn })(call);
    expect(r).toEqual({
      text: '{"pass":true}',
      model: "deepseek-v4.1",
      provider_request_id: "gen-1",
      usage: { input_tokens: 90, output_tokens: 5, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 },
    });
    expect(fetchFn.mock.calls[0][0]).toBe("https://api.parasail.io/v1/chat/completions");
    expect(JSON.parse(fetchFn.mock.calls[0][1]!.body as string)).toMatchObject({
      model: "deepseek-v4.1",
      max_tokens: 500,
      messages: [
        { role: "system", content: "grade" },
        { role: "user", content: "transcript" },
      ],
      response_format: { type: "json_schema", json_schema: { name: "verdict", strict: true } },
    });
  });

  it("OpenAI-compatible: a provider that refuses the schema (400) is asked again for plain JSON, with the schema in the instructions", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("json_schema not supported", { status: 400 }))
      .mockResolvedValueOnce(chatReply('{"pass":false}', { "x-request-id": "req_2" }));
    const r = await llmCaller({ kind: "openai-compatible", base_url: "https://api.parasail.io/v1" }, { fetchFn })(call);
    expect([r.text, r.provider_request_id]).toEqual(['{"pass":false}', "req_2"]);
    const retry = JSON.parse(fetchFn.mock.calls[1][1]!.body as string);
    expect(retry.response_format).toEqual({ type: "json_object" });
    expect(retry.messages[0].content).toContain('Answer with only a JSON object matching this JSON schema:\n{"type":"object"}');
  });

  it("waits out a provider's bad moment: an overloaded or rate-limited call is tried again, a refused one is not", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => void waits.push(ms);
    const twice = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"error":{"code":"server_is_overloaded"}}', { status: 503 }))
      .mockResolvedValueOnce(new Response("slow down", { status: 429, headers: { "retry-after": "3" } }))
      .mockResolvedValueOnce(chatReply('{"pass":true}', { "x-request-id": "req_3" }));
    const r = await llmCaller({ kind: "openai-compatible", base_url: "https://api.parasail.io/v1" }, { fetchFn: twice, sleep })(call);
    expect(r.text).toBe('{"pass":true}');
    expect(waits).toEqual([1500, 3000]); // its own first wait, then what the provider asked for

    const down = vi.fn<typeof fetch>(async () => new Response("overloaded", { status: 503 }));
    await expect(llmCaller({ kind: "openai" }, { fetchFn: down, sleep })(call)).rejects.toThrow("OpenAI 503");
    expect(down).toHaveBeenCalledTimes(4); // the call and three more tries

    const refused = vi.fn<typeof fetch>(async () => new Response("bad key", { status: 401 }));
    await expect(llmCaller({ kind: "openai" }, { fetchFn: refused, sleep })(call)).rejects.toThrow("OpenAI 401");
    expect(refused).toHaveBeenCalledTimes(1);
  });
});
