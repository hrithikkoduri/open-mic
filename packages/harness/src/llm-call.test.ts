import { describe, expect, it, vi } from "vitest";
import { openaiCaller } from "./llm-call.ts";

describe("openaiCaller", () => {
  it("sends instructions, input and an optional strict schema; returns text, usage and the request id", async () => {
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
    const r = await openaiCaller({ fetchFn })({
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
    expect((fetchFn.mock.calls[0][1]!.headers as Record<string, string>).authorization).toBe("Bearer stub");
  });
});
