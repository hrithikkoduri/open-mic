import { writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { asPrompt, askCodingAgent, PlayersAway, type RunCommand } from "./coding-agent-llm.ts";

const schema = { name: "reply", schema: { type: "object" } };
const call = { model: "sonnet", instructions: "You judge.", input: [{ role: "user" as const, content: "TRANSCRIPT" }], schema };

describe("the user's own coding agent, asked one thing", () => {
  it("runs Claude Code without tools, settings or a saved session, and reads its structured answer", async () => {
    const run = vi.fn<RunCommand>(async () => ({ code: 0, out: JSON.stringify({ structured_output: { pass: true }, usage: { input_tokens: 5, output_tokens: 7 } }), err: "" }));
    const answer = await askCodingAgent("claude", call, run);
    expect(answer).toEqual({ text: '{"pass":true}', usage: { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
    const [command, args, stdin, cwd] = run.mock.calls[0];
    expect(command).toBe("claude");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args).toEqual(expect.arrayContaining(["--no-session-persistence", "--strict-mcp-config", "--json-schema"]));
    expect(stdin).toBe("TRANSCRIPT");
    expect(cwd).toContain("open-mic-behind-");
  });

  it("asks Codex the same way", async () => {
    const run: RunCommand = async (_, args) => {
      writeFileSync(args[args.indexOf("--output-last-message") + 1], '{"pass":false}\n');
      return { code: 0, out: "", err: "" };
    };
    expect((await askCodingAgent("codex", call, run)).text).toBe('{"pass":false}');
  });

  it("tells being signed out or out of plan from a call that merely failed", async () => {
    const says =
      (result: string): RunCommand =>
      async () => ({ code: 1, out: JSON.stringify({ is_error: true, result }), err: "" });
    await expect(askCodingAgent("claude", call, says("Invalid API key · Please run /login"))).rejects.toBeInstanceOf(PlayersAway);
    await expect(askCodingAgent("claude", call, says("You've hit your session limit · resets 3pm"))).rejects.toBeInstanceOf(PlayersAway);
    const other = await askCodingAgent("claude", call, says("API Error: 529 overloaded")).catch((e: Error) => e);
    expect(other).toBeInstanceOf(Error);
    expect(other).not.toBeInstanceOf(PlayersAway);
  });

  it("puts a conversation in one message, from the player's side", () => {
    expect(
      asPrompt([
        { role: "user", content: "(open)" },
        { role: "assistant", content: "Cancel it" },
        { role: "user", content: "Which one?" },
      ]),
    ).toBe("The conversation so far:\n\nTHEM: (open)\n\nYOU: Cancel it\n\nTHEM: Which one?\n\nWrite your next message, as YOU.");
  });
});
