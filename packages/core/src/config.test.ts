import { describe, expect, it } from "vitest";
import { AgentConfig } from "./config.ts";

const llm = [{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }];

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
    const base = { adapter: "python a.py", llm: [{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }] };
    expect(AgentConfig.parse(base).reset).toEqual({ mode: "none" });
    expect(AgentConfig.parse({ ...base, reset: { mode: "command", run: "psql -c 'truncate bookings'" } }).reset.mode).toBe("command");
    expect(AgentConfig.parse({ ...base, reset: { mode: "checkpoint" } }).reset.mode).toBe("checkpoint");
    expect(AgentConfig.safeParse({ ...base, reset: { mode: "command" } }).success).toBe(false);
  });
});
