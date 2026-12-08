// `apl setup`: adds Agent Playground to Claude Code as a plugin (SPEC §5.1). The installed package is itself the plugin
// (.claude-plugin/, .mcp.json, dist/, skills/) and a one-plugin marketplace, so Claude Code reads the MCP server and the
// skill from it. The plugin is recorded in ~/.claude/settings.json; a server added with `claude mcp add` lives in
// ~/.claude.json instead, and on 2026-12-08 that entry vanished within minutes of being added.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PLUGIN = "agent-playground@agent-playground";
const MARKETPLACE = "agent-playground";
/** Tools the check expects the server to list: the audit and the start of a playground. */
const EXPECTED_TOOLS = ["scan_repo", "start_playground"];

const claude = (...args: string[]) => execFileSync("claude", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const quietly = (...args: string[]) => {
  try {
    claude(...args);
  } catch {
    // nothing to undo
  }
};
const why = (err: unknown) => String((err as { stderr?: string }).stderr || (err as Error).message).trim();

export function claudeInstalled(): boolean {
  try {
    claude("--version");
    return true;
  } catch {
    return false;
  }
}

/** Earlier versions added the server with `claude mcp add` and copied the skill to ~/.claude/skills: remove both, so Claude Code doesn't load Agent Playground twice. */
function removeOldInstall() {
  quietly("mcp", "remove", "-s", "user", "agent-playground");
  const skill = join(homedir(), ".claude", "skills", "agent-playground");
  if (existsSync(join(skill, "SKILL.md")) && /^name: agent-playground$/m.test(readFileSync(join(skill, "SKILL.md"), "utf8"))) rmSync(skill, { recursive: true });
}

/** Installs (or refreshes, after an upgrade) the plugin from the package folder. Throws with Claude Code's own message. */
export function installPlugin(packageRoot: string) {
  removeOldInstall();
  quietly("plugin", "uninstall", PLUGIN);
  quietly("plugin", "marketplace", "remove", MARKETPLACE);
  try {
    claude("plugin", "marketplace", "add", packageRoot);
    claude("plugin", "install", PLUGIN);
  } catch (err) {
    throw new Error(`Claude Code couldn't install the plugin: ${why(err)}`);
  }
}

/** Is the plugin installed and enabled in Claude Code? */
export function pluginEnabled(): boolean {
  try {
    const out = claude("plugin", "list", "--json");
    const plugins = JSON.parse(out.slice(out.indexOf("["))) as Array<{ id: string; enabled: boolean }>;
    return plugins.some((p) => p.id === PLUGIN && p.enabled);
  } catch {
    return false;
  }
}

/** Starts the MCP server the way the plugin does and asks it for its tools (MCP over stdio). */
export function serverTools(packageRoot: string, timeoutMs = 20_000): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const server = spawn("node", [join(packageRoot, "dist", "apl-mcp.mjs")], { stdio: ["pipe", "pipe", "pipe"] });
    const timer = setTimeout(() => finish(new Error(`the MCP server didn't answer within ${timeoutMs / 1000} s`)), timeoutMs);
    let out = "";
    let err = "";
    const finish = (result: string[] | Error) => {
      clearTimeout(timer);
      server.kill();
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const send = (msg: object) => server.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    server.stderr.on("data", (d) => (err += d));
    server.on("error", (e) => finish(new Error(`couldn't start node: ${e.message}`)));
    server.on("exit", (code) => finish(new Error(`the MCP server exited (code ${code}): ${err.trim().slice(0, 300)}`)));
    server.stdout.on("data", (d) => {
      out += d;
      for (const line of out.split("\n").slice(0, -1)) {
        const msg = JSON.parse(line) as { id?: number; result?: { tools?: Array<{ name: string }> } };
        if (msg.id === 1) {
          send({ method: "notifications/initialized" });
          send({ id: 2, method: "tools/list" });
        }
        if (msg.id === 2) finish((msg.result?.tools ?? []).map((t) => t.name));
      }
      out = out.slice(out.lastIndexOf("\n") + 1);
    });
    send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "apl-setup", version: "1" } } });
  });
}

/** What's wrong with Agent Playground in Claude Code, or undefined when the plugin is enabled and its server lists the tools. */
export async function claudeCodeProblem(packageRoot: string): Promise<string | undefined> {
  if (!claudeInstalled()) return "Claude Code isn't installed (no claude command)";
  if (!pluginEnabled()) return "the Agent Playground plugin isn't installed in Claude Code";
  try {
    const tools = await serverTools(packageRoot);
    const missing = EXPECTED_TOOLS.filter((t) => !tools.includes(t));
    return missing.length ? `the MCP server is missing ${missing.join(", ")}` : undefined;
  } catch (err) {
    return (err as Error).message;
  }
}
