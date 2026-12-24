// The simulated users, the judge and the pretend services played by the coding agent the user already connected: a
// Claude Code (or Codex) of its own runs behind the one they talk to, one short call at a time. It has no tools, no memory
// of the conversation they are having, and nothing of the repo, so it can't know the fixes it is judging.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Driver } from "./drivers.ts";

export interface CodingAgentCall {
  /** Claude Code's model alias (haiku, sonnet); Codex uses the model the user has set. */
  model?: string;
  instructions: string;
  input: Array<{ role: "user" | "assistant"; content: string }>;
  schema?: { name: string; schema: Record<string, unknown> };
}

export interface CodingAgentAnswer {
  text: string;
  usage?: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
}

/**
 * The coding agent can't play anyone right now: it is signed out, or the user's plan has reached its limit. Trying the
 * next test would only fail the same way.
 */
export class PlayersAway extends Error {}
const AWAY =
  /\b(usage|session|weekly|5-hour|rate) limit|limit (?:reached|will reset)|hit your\b.*\blimit|\/login|not logged in|please (?:log|sign) in|invalid api key|authentication_error|401 unauthorized/i;
const failed = (who: string, said: string) => {
  const why = `${who}: ${said.trim().slice(-300)}`;
  return AWAY.test(said) ? new PlayersAway(why) : new Error(why);
};

/** Runs a command with a text on its stdin; answers its stdout, or throws with what it said. */
export type RunCommand = (command: string, args: string[], stdin: string, cwd: string) => Promise<{ code: number; out: string; err: string }>;

const LIMIT_MS = 180_000;

const runCommand: RunCommand = (command, args, stdin, cwd) =>
  new Promise((done, fail) => {
    // An API key in the environment would be billed instead of the user's sign-in.
    const { ANTHROPIC_API_KEY: _a, OPENAI_API_KEY: _o, CODEX_API_KEY: _c, ...env } = process.env;
    const child = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], timeout: LIMIT_MS });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", fail);
    child.on("close", (code) => done({ code: code ?? 1, out, err }));
    child.stdin.on("error", () => undefined); // it ended before reading everything: its exit says why
    child.stdin.end(stdin);
  });

/** A conversation as one prompt: these commands take a single message, not a list of them. */
export function asPrompt(input: CodingAgentCall["input"]): string {
  if (input.length === 1) return input[0].content;
  const lines = input.map((m) => `${m.role === "assistant" ? "YOU" : "THEM"}: ${m.content}`);
  return `The conversation so far:\n\n${lines.join("\n\n")}\n\nWrite your next message, as YOU.`;
}

interface ClaudeResult {
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  usage?: Partial<NonNullable<CodingAgentAnswer["usage"]>>;
}

async function askClaude(call: CodingAgentCall, run: RunCommand, cwd: string): Promise<CodingAgentAnswer> {
  const args = [
    "-p",
    "--model",
    call.model ?? "haiku",
    "--tools",
    "",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--output-format",
    "json",
    "--system-prompt",
    call.instructions,
  ];
  if (call.schema) args.push("--json-schema", JSON.stringify(call.schema.schema));
  const { code, out, err } = await run("claude", args, asPrompt(call.input), cwd);
  let answer: ClaudeResult | undefined;
  try {
    const parsed = JSON.parse(out) as ClaudeResult | ClaudeResult[];
    answer = Array.isArray(parsed) ? parsed.at(-1) : parsed;
  } catch {
    // not an answer: what it printed is the reason
  }
  if (code !== 0 || !answer || answer.is_error) throw failed("Claude Code", answer?.result || err || out || `stopped with ${code}`);
  const u = answer.usage;
  return {
    text: call.schema && answer.structured_output !== undefined ? JSON.stringify(answer.structured_output) : (answer.result ?? ""),
    ...(u && {
      usage: {
        input_tokens: u.input_tokens ?? 0,
        output_tokens: u.output_tokens ?? 0,
        cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
      },
    }),
  };
}

async function askCodex(call: CodingAgentCall, run: RunCommand, cwd: string): Promise<CodingAgentAnswer> {
  const answerFile = join(cwd, "answer.txt");
  const args = ["exec", "--skip-git-repo-check", "--ephemeral", "--sandbox", "read-only", "--output-last-message", answerFile];
  if (call.schema) {
    writeFileSync(join(cwd, "schema.json"), JSON.stringify(call.schema.schema));
    args.push("--output-schema", join(cwd, "schema.json"));
  }
  const { code, out, err } = await run("codex", [...args, "-"], `${call.instructions}\n\nDon't run commands or read files: only answer.\n\n${asPrompt(call.input)}`, cwd);
  if (code !== 0) throw failed("Codex", err || out || `stopped with ${code}`);
  return { text: readFileSync(answerFile, "utf8").trim() };
}

/** One call to the user's own coding agent, in an empty folder of its own. */
export async function askCodingAgent(driver: Driver, call: CodingAgentCall, run: RunCommand = runCommand): Promise<CodingAgentAnswer> {
  const cwd = mkdtempSync(join(tmpdir(), "open-mic-behind-"));
  try {
    return await (driver === "codex" ? askCodex : askClaude)(call, run, cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
