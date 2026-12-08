// One LLM call for the runner's simulated user and judge, made on the agent computer so Runta's gateway swaps
// in the user's key (it never exists outside Runta). OpenAI Responses API, optionally with a strict JSON schema.
// The provider request id comes back so these tokens are kept apart from the agent's.
import { z } from "zod";

export const LlmCallRequest = z.object({
  model: z.string().min(1),
  instructions: z.string(),
  /** The conversation, in the caller's chosen roles. */
  input: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).min(1),
  max_output_tokens: z.number().int().positive().max(32_000).default(2000),
  /** When set, the answer must be JSON matching this schema (OpenAI structured outputs). */
  schema: z.object({ name: z.string(), schema: z.record(z.string(), z.unknown()) }).optional(),
});
export type LlmCallRequest = z.input<typeof LlmCallRequest>;

export interface LlmCallResult {
  text: string;
  model?: string;
  provider_request_id?: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
}

export type LlmCaller = (request: z.infer<typeof LlmCallRequest>) => Promise<LlmCallResult>;

export function openaiCaller({ apiKey = "stub", fetchFn = fetch }: { apiKey?: string; fetchFn?: typeof fetch } = {}): LlmCaller {
  return async ({ model, instructions, input, max_output_tokens, schema }) => {
    const res = await fetchFn("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        instructions,
        input,
        max_output_tokens,
        ...(schema && { text: { format: { type: "json_schema", name: schema.name, strict: true, schema: schema.schema } } }),
      }),
    });
    const provider_request_id = res.headers.get("x-request-id") ?? undefined;
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as {
      model?: string;
      output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
      usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } };
    };
    const text = (data.output ?? [])
      .flatMap((o) => o.content ?? [])
      .filter((c) => c.type === "output_text")
      .map((c) => c.text ?? "")
      .join("");
    const u = data.usage;
    return {
      text,
      model: data.model,
      provider_request_id,
      usage: u && { input_tokens: u.input_tokens ?? 0, output_tokens: u.output_tokens ?? 0, cache_read_input_tokens: u.input_tokens_details?.cached_tokens ?? 0, cache_creation_input_tokens: 0 },
    };
  };
}
