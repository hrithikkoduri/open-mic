// One LLM call for the runner's simulated user and judge, made on the agent computer so Runta's gateway swaps
// in the user's key (it never exists outside Runta). OpenAI's Responses API, or Chat Completions for an OpenAI-compatible
// endpoint, optionally with a strict JSON schema.
// The provider request id comes back so these tokens are kept apart from the agent's.
import { baseUrlOf, type LlmEndpoint } from "@open-mic/core";
import { z } from "zod";

export const LlmCallRequest = z.object({
  model: z.string().min(1),
  instructions: z.string(),
  /** The conversation, in the caller's chosen roles. */
  input: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).min(1),
  max_output_tokens: z.number().int().positive().max(32_000).default(2000),
  /** Who is being played, for the record of the coding agent that plays them (core behind.ts). Not sent to a model. */
  as: z.object({ part: z.enum(["user", "service", "judge"]), who: z.string(), what: z.string().optional() }).optional(),
  /** When set, the answer must be JSON matching this schema (OpenAI structured outputs). */
  schema: z.object({ name: z.string(), schema: z.record(z.string(), z.unknown()) }).optional(),
  /** The answer must be one JSON value, of any shape (JSON mode). For what a strict schema can't describe, such as a free-form body. */
  json: z.boolean().optional(),
});
export type LlmCallRequest = z.input<typeof LlmCallRequest>;

export interface LlmCallResult {
  text: string;
  model?: string;
  provider_request_id?: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
}

export type LlmCaller = (request: z.infer<typeof LlmCallRequest>) => Promise<LlmCallResult>;

type Usage = NonNullable<LlmCallResult["usage"]>;
const usageOf = (u?: {
  input_tokens?: number;
  output_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  input_tokens_details?: { cached_tokens?: number };
  prompt_tokens_details?: { cached_tokens?: number };
}): Usage | undefined =>
  u && {
    input_tokens: u.input_tokens ?? u.prompt_tokens ?? 0,
    output_tokens: u.output_tokens ?? u.completion_tokens ?? 0,
    cache_read_input_tokens: u.input_tokens_details?.cached_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0,
    cache_creation_input_tokens: 0,
  };

/**
 * A provider's bad moment (overloaded, rate limited, a gateway error, a dropped connection) is waited out: up to three
 * more tries, a few seconds apart, or as long as the provider's retry-after says (twenty seconds at most). Without
 * this, one 503 from OpenAI ended a test (two in the first end-user run, 2026-12-09).
 */
const RETRY_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
const RETRY_WAITS_MS = [1500, 4000, 10_000];
export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function patient(fetchFn: typeof fetch, sleep: Sleep): typeof fetch {
  return async (input, init) => {
    for (let attempt = 0; ; attempt++) {
      const wait = RETRY_WAITS_MS[attempt];
      try {
        const res = await fetchFn(input, init);
        if (wait === undefined || !RETRY_STATUS.has(res.status)) return res;
        const asked = Number(res.headers.get("retry-after")) * 1000;
        await sleep(Number.isFinite(asked) && asked > 0 ? Math.min(asked, 20_000) : wait);
      } catch (err) {
        if (wait === undefined) throw err;
        await sleep(wait);
      }
    }
  };
}

/**
 * OpenAI refuses JSON mode (400) unless an input message has the word "JSON"; the instructions don't count. A fake
 * service whose brief never says it (a web page, plain text) then could not answer at all: every page of the simulated
 * web came back 502 in a whole round (2026-12-09). So the last message says it when none does.
 */
export function namingJson<M extends { content: string }>(input: M[]): M[] {
  if (input.length === 0 || input.some((m) => /json/i.test(m.content))) return input;
  return input.map((m, i) => (i === input.length - 1 ? { ...m, content: `${m.content}\n\nAnswer in JSON.` } : m));
}

/** OpenAI's Responses API, with a strict JSON schema when asked. */
function responsesCaller(baseUrl: string, apiKey: string, fetchFn: typeof fetch): LlmCaller {
  return async ({ model, instructions, input, max_output_tokens, schema, json }) => {
    const res = await fetchFn(`${baseUrl}/responses`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        instructions,
        input: json && !schema ? namingJson(input) : input,
        max_output_tokens,
        ...(schema ? { text: { format: { type: "json_schema", name: schema.name, strict: true, schema: schema.schema } } } : json ? { text: { format: { type: "json_object" } } } : {}),
      }),
    });
    const provider_request_id = res.headers.get("x-request-id") ?? undefined;
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { model?: string; output?: Array<{ content?: Array<{ type: string; text?: string }> }>; usage?: Parameters<typeof usageOf>[0] };
    const text = (data.output ?? [])
      .flatMap((o) => o.content ?? [])
      .filter((c) => c.type === "output_text")
      .map((c) => c.text ?? "")
      .join("");
    return { text, model: data.model, provider_request_id, usage: usageOf(data.usage) };
  };
}

/**
 * Chat Completions, which every OpenAI-compatible API speaks (OpenRouter, Parasail, vLLM...). A JSON schema is asked
 * for strictly; a provider that refuses that (400) is asked once more for plain JSON mode, with the schema in the
 * instructions, and the answer is still checked by the caller.
 */
function chatCaller(baseUrl: string, apiKey: string, fetchFn: typeof fetch): LlmCaller {
  const post = (body: object) =>
    fetchFn(`${baseUrl}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  return async ({ model, instructions, input, max_output_tokens, schema, json }) => {
    const base = { model, max_tokens: max_output_tokens, messages: [{ role: "system", content: instructions }, ...input] };
    let res = await post(
      schema
        ? { ...base, response_format: { type: "json_schema", json_schema: { name: schema.name, strict: true, schema: schema.schema } } }
        : json
          ? { ...base, response_format: { type: "json_object" } }
          : base,
    );
    if (!schema && json && res.status === 400) res = await post(base); // no JSON mode there: the instructions still ask for JSON, and the caller checks it
    if (schema && res.status === 400) {
      const withSchema = `${instructions}\n\nAnswer with only a JSON object matching this JSON schema:\n${JSON.stringify(schema.schema)}`;
      res = await post({ ...base, messages: [{ role: "system", content: withSchema }, ...input], response_format: { type: "json_object" } });
    }
    if (!res.ok) throw new Error(`${new URL(baseUrl).host} ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { id?: string; model?: string; choices?: Array<{ message?: { content?: string | null } }>; usage?: Parameters<typeof usageOf>[0] };
    return { text: data.choices?.[0]?.message?.content ?? "", model: data.model, provider_request_id: res.headers.get("x-request-id") ?? data.id, usage: usageOf(data.usage) };
  };
}

/** The caller for the playground's own models, at its LLM endpoint (playgroundEndpoint); the key is "stub", swapped in by Runta. */
export function llmCaller(
  endpoint: Pick<LlmEndpoint, "kind" | "base_url">,
  { apiKey = "stub", fetchFn = fetch, sleep = realSleep }: { apiKey?: string; fetchFn?: typeof fetch; sleep?: Sleep } = {},
): LlmCaller {
  if (endpoint.kind === "anthropic") throw new Error("the playground's own models need an OpenAI or OpenAI-compatible endpoint");
  const fetching = patient(fetchFn, sleep);
  return endpoint.kind === "openai" ? responsesCaller(baseUrlOf(endpoint), apiKey, fetching) : chatCaller(baseUrlOf(endpoint), apiKey, fetching);
}
