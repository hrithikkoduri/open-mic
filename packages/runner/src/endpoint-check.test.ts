import { describe, expect, it } from "vitest";
import { checkEndpoint, closestModels, endpointLabel, keyPageOf } from "./endpoint-check.ts";
import { sandboxStep } from "./key-flows.ts";
import { whyKey } from "./onboarding.ts";

const parasail = { name: "parasail", kind: "openai-compatible" as const, base_url: "https://api.parasail.io/v1", key_env: "LLM_API_KEY", models: ["parasail-deepseek-v4.1"] };
const openai = { name: "openai", kind: "openai" as const, key_env: "OPENAI_API_KEY", models: ["gpt-5.2"] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fake endpoint: the key "good" works; /models lists `listed`; chat works for listed models only. */
function endpoint(listed: string[], { listNeedsKey = true } = {}) {
  const calls: string[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const key = headers.authorization?.replace("Bearer ", "") ?? headers["x-api-key"];
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.endsWith("/models")) return listNeedsKey && key !== "good" ? json(401, { error: { message: "Invalid API key." } }) : json(200, { data: listed.map((id) => ({ id })) });
    if (key !== "good") return json(401, { error: { message: "No auth credentials found" } });
    const model = JSON.parse(String(init?.body)).model as string;
    return listed.includes(model) ? json(200, { choices: [{ message: { content: "ok" } }] }) : json(404, { error: { message: `Model ${model} not found` } });
  }) as typeof fetch;
  return { fetchFn, calls };
}

describe("checkEndpoint", () => {
  it("accepts a working key and an existing model, trying the model with a one-token call", async () => {
    const { fetchFn, calls } = endpoint(["parasail-deepseek-v4.1", "parasail-qwen3"]);
    expect(await checkEndpoint(parasail, "good", fetchFn)).toEqual({ problems: [] });
    expect(calls).toEqual(["GET https://api.parasail.io/v1/models", "POST https://api.parasail.io/v1/chat/completions"]);
  });

  it("refuses a bad key even where the model list doesn't need one (OpenRouter)", async () => {
    const { fetchFn } = endpoint(["deepseek/deepseek-v4.1"], { listNeedsKey: false });
    const openrouter = { ...parasail, name: "openrouter", base_url: "https://openrouter.ai/api/v1", models: ["deepseek/deepseek-v4.1"] };
    expect((await checkEndpoint(openrouter, "bad", fetchFn)).refused).toBe("OpenRouter refused this key (401): No auth credentials found.");
  });

  it("reports a model the endpoint doesn't have, with the closest names it lists", async () => {
    const { fetchFn } = endpoint(["parasail-deepseek-v4.1", "parasail-deepseek-r2", "parasail-qwen3"]);
    const check = await checkEndpoint({ ...parasail, models: ["deepseek-v4.1"] }, "good", fetchFn);
    expect(check.refused).toBeUndefined();
    expect(check.problems).toEqual(['Parasail has no model "deepseek-v4.1"; closest: parasail-deepseek-v4.1, parasail-deepseek-r2 (Parasail: Model deepseek-v4.1 not found)']);
  });

  it("checks OpenAI's key and models from its model list, with no call", async () => {
    const { fetchFn, calls } = endpoint(["gpt-5.2", "gpt-5.4-mini"]);
    expect(await checkEndpoint(openai, "good", fetchFn)).toEqual({ problems: [] });
    expect((await checkEndpoint(openai, "bad", fetchFn)).refused).toBe("OpenAI refused this key (401): Invalid API key.");
    expect((await checkEndpoint({ ...openai, models: ["gpt-9"] }, "good", fetchFn)).problems).toEqual(['OpenAI has no model "gpt-9"; closest: gpt-5.2, gpt-5.4-mini']);
    const empty = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    expect((await checkEndpoint(parasail, "bad", empty)).refused).toBe("Parasail refused this key (401): the key isn't valid.");
    expect(calls.every((c) => c.startsWith("GET"))).toBe(true);
  });
});

describe("closestModels, labels and key pages", () => {
  it("puts the same letters and digits first, then shared words with versions counting double", () => {
    expect(closestModels("DeepSeek V4.1", ["deepseek-v4.1", "parasail-deepseek-v4.1", "deepseek-r2", "qwen3"])).toEqual(["deepseek-v4.1", "parasail-deepseek-v4.1", "deepseek-r2"]);
    expect(closestModels("gpt-5.2-mini-turbo", ["gpt-5", "gpt-5.2", "gpt-5.4-mini", "gpt-realtime-mini", "o3"])).toEqual(["gpt-5.2", "gpt-realtime-mini", "gpt-5.4-mini"]);
  });

  it("names endpoints and knows where keys are made", () => {
    expect(endpointLabel(openai)).toBe("OpenAI");
    expect(endpointLabel(parasail)).toBe("Parasail");
    expect(endpointLabel({ ...parasail, base_url: "https://llm.acme.internal/v1" })).toBe("llm.acme.internal");
    expect(keyPageOf(parasail)).toBe("https://platform.parasail.io/keys");
    expect(keyPageOf({ ...parasail, base_url: "https://llm.acme.internal/v1" })).toBeUndefined();
  });
});

describe("why a key is asked for", () => {
  const agent = { agent: true, playground: false };
  const at = (base_url: string, models: string[]) => ({ name: "x", kind: "openai-compatible" as const, base_url, key_env: "KEY", models });

  it("names the model the agent runs on and whose key it needs", () => {
    expect(whyKey({ ...openai, models: ["gpt-5.2"] }, agent, false)).toBe("Your agent runs on gpt-5.2, so it needs an OpenAI key");
    expect(whyKey(at("https://api.deepseek.com/v1", ["deepseek-chat"]), agent, false)).toBe("Your agent runs on deepseek-chat, so it needs a DeepSeek key");
  });

  it("says through whom, when another provider serves the model", () => {
    expect(whyKey(at("https://api.fireworks.ai/inference/v1", ["accounts/fireworks/models/deepseek-v3"]), agent, false)).toBe(
      "Your agent runs on deepseek-v3 through Fireworks, so it needs a Fireworks key",
    );
  });

  it("holds up with several endpoints, many models, and an address it has no name for", () => {
    expect(whyKey({ ...openai, models: ["gpt-5.2"] }, agent, true)).toBe("Your agent uses gpt-5.2, so it needs an OpenAI key");
    expect(whyKey(at("https://llm.acme.internal/v1", ["a", "b", "c"]), agent, false)).toBe("Your agent runs on llm.acme.internal, so it needs a key for llm.acme.internal");
  });
});

describe("sandboxStep", () => {
  const acct = {} as Parameters<typeof sandboxStep>[1];

  it("asks for an outside code provider's key, and for nothing when the agent has none", () => {
    const e2b = { mode: "external" as const, host: "api.e2b.dev", env: "E2B_API_KEY", header: "X-API-Key", value_template: "${secret}" };
    expect(sandboxStep({ sandbox: e2b }, acct)).toMatchObject({ id: "key:sandbox", title: "Your agent runs its code on E2B, so it needs an E2B key", input: "E2B API key" });
    expect(sandboxStep({ sandbox: { mode: "none" } }, acct)).toBeUndefined();
  });
});
