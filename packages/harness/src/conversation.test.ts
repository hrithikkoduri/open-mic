import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Conversation } from "./conversation.ts";
import { agentEnv } from "./env.ts";

const echo = fileURLToPath(new URL("../test-agents/echo.mjs", import.meta.url));
const start = (env: Record<string, string> = {}) => Conversation.start({ command: `node ${echo}`, cwd: process.cwd(), env: { PATH: process.env.PATH ?? "", ...env } });

describe("Conversation", () => {
  it("passes a user message and reads the agent's turn, keeping log lines", async () => {
    const c = start();
    const turn = await c.send("hello", 5000);
    expect(turn.ended).toBe("turn_end");
    expect(turn.messages).toEqual([{ type: "agent", text: "echo: hello" }, { type: "step", name: "lookup", detail: { query: "hello" } }, { type: "waiting" }]);
    expect(turn.logs).toEqual(["echo agent ready"]);
    expect((await c.send("bye", 5000)).messages.at(-1)).toEqual({ type: "done" });
    await c.stop();
  });

  it("reports an adapter that crashes mid-turn, with its stderr", async () => {
    const c = start();
    const turn = await c.send("crash", 5000);
    expect(turn.ended).toBe("exited");
    expect(turn.messages).toEqual([{ type: "agent", text: "about to crash" }]);
    const stopped = await c.stop();
    expect(stopped.exit_code).toBe(3);
    expect(stopped.stderr_tail).toMatch(/boom/);
    expect((await c.send("anyone there?", 1000)).ended).toBe("exited");
  });

  it("times out a slow turn, and the reply is still there on the next read", async () => {
    const c = start();
    expect((await c.send("slow", 300)).ended).toBe("timeout");
    const late = await c.send("next", 5000);
    expect(late.messages[0]).toEqual({ type: "agent", text: "echo: slow" });
    await c.stop();
  });

  it("stops a running adapter", async () => {
    const c = start();
    await c.send("hi", 5000);
    const stopped = await c.stop(500);
    expect(stopped.exit_code === null || typeof stopped.exit_code === "number").toBe(true);
  });

  it("runs the agent with stub keys and the task id", async () => {
    const env = agentEnv({ llm: [{ name: "openai", kind: "openai" as const, key_env: "OPENAI_API_KEY", models: [] }], services: [], env: {} }, "book-standup", {
      PATH: process.env.PATH,
      OPENAI_API_KEY: "sk-real",
    });
    const c = start(env);
    expect((await c.send("env", 5000)).messages[0]).toEqual({ type: "agent", text: "task=book-standup key=stub" });
    await c.stop();
  });
});

describe("agentEnv", () => {
  it("adds the plain settings and fake-service URLs, and never passes a real key through", () => {
    const env = agentEnv(
      {
        llm: [{ name: "openai", kind: "openai" as const, key_env: "OPENAI_API_KEY", models: [] }],
        services: [{ name: "orders", env: { ORDERS_API_URL: "http://127.0.0.1:7071/orders" } }],
        env: { LLM_MODEL: "gpt-5.2" },
      },
      "t1",
      { HOME: "/root", OPENAI_API_KEY: "sk-real", UNSET: undefined },
    );
    expect(env).toEqual({ HOME: "/root", OPENAI_API_KEY: "stub", LLM_MODEL: "gpt-5.2", ORDERS_API_URL: "http://127.0.0.1:7071/orders", OPEN_MIC_TASK_ID: "t1" });
  });
});
