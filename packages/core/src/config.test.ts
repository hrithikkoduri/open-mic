import { describe, expect, it } from "vitest";
import { AgentConfig, baseUrlOf, endpointsNeedingKeys, hostOf, playgroundEndpoint } from "./config.ts";

const llm = [{ name: "openai", kind: "openai", key_env: "OPENAI_API_KEY" }];

describe("AgentConfig", () => {
  it("defaults to no start processes and no sandbox", () => {
    const parsed = AgentConfig.parse({ adapter: "node adapter.mjs", llm });
    expect(parsed.start).toEqual([]);
    expect(parsed.sandbox).toEqual({ mode: "none" });
  });

  it("accepts a multi-process agent with a sandbox on Runta", () => {
    const parsed = AgentConfig.parse({
      adapter: "node adapter.mjs",
      llm,
      start: [
        { name: "db", run: "pg_ctl start -D /var/pg", ready: "pg_isready" },
        { name: "server", run: "npm run start" },
      ],
      sandbox: { mode: "runta" },
    });
    expect(parsed.start.map((p) => p.name)).toEqual(["db", "server"]);
  });

  it("requires a host and key env for an external sandbox", () => {
    expect(AgentConfig.safeParse({ adapter: "a", llm, sandbox: { mode: "external" } }).success).toBe(false);
    expect(AgentConfig.safeParse({ adapter: "a", llm, sandbox: { mode: "external", host: "api.e2b.dev", env: "E2B_API_KEY" } }).success).toBe(true);
  });
});

describe("reset between pairs", () => {
  it("defaults to none, and accepts a command or a checkpoint", () => {
    const base = { adapter: "python a.py", llm };
    expect(AgentConfig.parse(base).reset).toEqual({ mode: "none" });
    expect(AgentConfig.parse({ ...base, reset: { mode: "command", run: "psql -c 'truncate bookings'" } }).reset.mode).toBe("command");
    expect(AgentConfig.parse({ ...base, reset: { mode: "checkpoint" } }).reset.mode).toBe("checkpoint");
    expect(AgentConfig.safeParse({ ...base, reset: { mode: "command" } }).success).toBe(false);
  });
});

describe("LLM endpoints", () => {
  const parasail = { name: "parasail", kind: "openai-compatible" as const, base_url: "https://api.parasail.io/v1/", key_env: "LLM_API_KEY", models: ["parasail-deepseek-v4.1"] };
  const claude = { name: "claude", kind: "anthropic" as const, key_env: "ANTHROPIC_API_KEY", models: [] };

  it("needs a base_url only for an OpenAI-compatible endpoint, and takes plain settings in env", () => {
    expect(AgentConfig.safeParse({ adapter: "a", llm: [{ ...parasail, base_url: undefined }] }).success).toBe(false);
    const parsed = AgentConfig.parse({ adapter: "a", llm: [parasail], env: { LLM_BASE_URL: "https://api.parasail.io/v1", LLM_MODEL: "parasail-deepseek-v4.1" } });
    expect(parsed.env.LLM_MODEL).toBe("parasail-deepseek-v4.1");
    expect([baseUrlOf(parasail), hostOf(parasail), baseUrlOf(claude), hostOf(llm[0] as typeof claude)]).toEqual([
      "https://api.parasail.io/v1",
      "api.parasail.io",
      "https://api.anthropic.com/v1",
      "api.openai.com",
    ]);
  });

  it("gives the playground's own models the agent's OpenAI-compatible endpoint, or adds OpenAI for an Anthropic-only agent", () => {
    expect(playgroundEndpoint({ llm: [claude, parasail] }).name).toBe("parasail");
    expect(endpointsNeedingKeys({ llm: [parasail] }, "llm").map((e) => e.name)).toEqual(["parasail"]);
    expect(endpointsNeedingKeys({ llm: [claude] }, "llm").map((e) => e.name)).toEqual(["claude", "openai"]);
    expect(endpointsNeedingKeys({ llm: [claude] }, "coding_agent").map((e) => e.name)).toEqual(["claude"]);
    expect(() => playgroundEndpoint({ llm: [claude] }, "claude")).toThrow("need an OpenAI or OpenAI-compatible endpoint");
    expect(() => playgroundEndpoint({ llm: [parasail] }, "nope")).toThrow('names the LLM endpoint "nope"');
  });
});
