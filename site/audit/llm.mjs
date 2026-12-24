// One LLM call that answers in a fixed JSON shape (OpenAI's Responses API, the provider Open Mic's judge uses too).
export function openai({ apiKey, fetchFn = fetch }) {
  return async ({ model, instructions, input, name, schema, max_output_tokens = 16_000, effort, cache_key }) => {
    const res = await fetchFn("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model, instructions, input, max_output_tokens, store: false, ...(cache_key && { prompt_cache_key: cache_key }), ...(effort && { reasoning: { effort } }), text: { format: { type: "json_schema", name, strict: true, schema } } }),
      signal: AbortSignal.timeout(240_000),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    if (data.status === "incomplete") throw new Error(`OpenAI stopped early: ${data.incomplete_details?.reason}`);
    // Now and then a model sends its whole answer twice, as two messages: the last one is the answer.
    const text = (data.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").at(-1)?.text ?? "";
    const cached = data.usage?.input_tokens_details?.cached_tokens ?? 0;
    return { answer: JSON.parse(text), usage: { model, input: data.usage.input_tokens - cached, cached, output: data.usage.output_tokens } };
  };
}

/** A strict JSON schema: every property required, nothing extra. */
export const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
export const arr = (items) => ({ type: "array", items });
export const str = (description) => ({ type: "string", ...(description && { description }) });
export const oneOf = (...values) => ({ type: "string", enum: values });
