// `open-mic setup` for Codex (BACKLOG 8). Codex reads the same plugin as Claude Code: the package's .claude-plugin/
// marketplace, its .mcp.json (Codex expands CLAUDE_PLUGIN_ROOT) and skills/ (tested 2026-12-22 with codex-cli 0.179.0:
// `codex plugin marketplace add <package>` then `codex plugin add open-mic@open-mic` lists the open-mic MCP server).
import { execFileSync } from "node:child_process";

const PLUGIN = "open-mic@open-mic";
const MARKETPLACE = "open-mic";
const codex = (...args: string[]) => execFileSync("codex", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const quietly = (...args: string[]) => {
  try {
    codex(...args);
  } catch {
    // nothing to undo
  }
};

export function codexInstalled(): boolean {
  try {
    return /codex/i.test(codex("--version"));
  } catch {
    return false;
  }
}

/** Installs (or refreshes, after an upgrade) the plugin in Codex. Throws with Codex's own message. */
export function installCodexPlugin(packageRoot: string) {
  quietly("plugin", "remove", PLUGIN);
  quietly("plugin", "marketplace", "remove", MARKETPLACE);
  try {
    codex("plugin", "marketplace", "add", packageRoot);
    codex("plugin", "add", PLUGIN);
  } catch (err) {
    throw new Error(`Codex couldn't install the plugin: ${String((err as { stderr?: string }).stderr || (err as Error).message).trim()}`);
  }
}

/** What's wrong with Open Mic in Codex, or undefined when its MCP server is listed and enabled. */
export function codexProblem(): string | undefined {
  try {
    const out = codex("mcp", "list");
    return /^open-mic\s.*enabled/m.test(out) ? undefined : "Codex doesn't list the open-mic MCP server as enabled";
  } catch (err) {
    return String((err as Error).message);
  }
}
