import { describe, expect, it } from "vitest";
import { apiFor, readUsage } from "./llm-usage.ts";

describe("apiFor", () => {
  it("knows each provider API by host and path", () => {
    expect(apiFor("api.openai.com", "/v1/responses")).toBe("openai_responses");
    expect(apiFor("api.openai.com", "/v1/chat/completions")).toBe("openai_chat");
    expect(apiFor("api.anthropic.com", "/v1/messages")).toBe("anthropic_messages");
    expect(apiFor("api.openai.com", "/v1/models")).toBe("other");
  });
});

describe("readUsage", () => {
  it("reads an OpenAI Responses reply, with cached tokens", () => {
    const body = JSON.stringify({ model: "gpt-5.4-mini-2026-03-17", usage: { input_tokens: 12402, input_tokens_details: { cached_tokens: 12288 }, output_tokens: 1492 } });
    expect(readUsage("openai_responses", "application/json", body)).toEqual({
      model: "gpt-5.4-mini-2026-03-17",
      usage: { input_tokens: 12402, output_tokens: 1492, cache_read_input_tokens: 12288, cache_creation_input_tokens: 0 },
    });
  });

  it("reads an OpenAI Responses stream from its response.completed event", () => {
    const body = [
      'event: response.created\ndata: {"type":"response.created","response":{"model":"gpt-5.4-mini"}}',
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"ok"}',
      'event: response.completed\ndata: {"type":"response.completed","response":{"model":"gpt-5.4-mini","usage":{"input_tokens":9,"output_tokens":3,"input_tokens_details":{"cached_tokens":0}}}}',
    ].join("\n\n");
    expect(readUsage("openai_responses", "text/event-stream; charset=utf-8", body).usage).toEqual({ input_tokens: 9, output_tokens: 3, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
  });

  it("reads an OpenAI chat-completions stream's final usage chunk", () => {
    const body = [
      'data: {"model":"gpt-5.4-mini","choices":[{"delta":{"content":"ok"}}],"usage":null}',
      'data: {"model":"gpt-5.4-mini","choices":[],"usage":{"prompt_tokens":20,"completion_tokens":2,"prompt_tokens_details":{"cached_tokens":4}}}',
      "data: [DONE]",
    ].join("\n\n");
    expect(readUsage("openai_chat", "text/event-stream", body)).toEqual({
      model: "gpt-5.4-mini",
      usage: { input_tokens: 20, output_tokens: 2, cache_read_input_tokens: 4, cache_creation_input_tokens: 0 },
    });
  });

  it("reads an Anthropic stream: input from message_start, output from message_delta", () => {
    const body = [
      'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-haiku-5-5","usage":{"input_tokens":96,"cache_read_input_tokens":44666,"cache_creation_input_tokens":112,"output_tokens":1}}}',
      'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":78}}',
    ].join("\n\n");
    expect(readUsage("anthropic_messages", "text/event-stream", body).usage).toEqual({ input_tokens: 96, output_tokens: 78, cache_read_input_tokens: 44666, cache_creation_input_tokens: 112 });
  });

  it("returns nothing for a reply it can't read", () => {
    expect(readUsage("openai_responses", "application/json", "not json")).toEqual({});
  });
});
