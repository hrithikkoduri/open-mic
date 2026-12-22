// Which coding agent drives Open Mic: Claude Code or Codex (BACKLOG 8). Both run the same MCP server and skill (Codex
// installs the Claude plugin as it is: it reads .claude-plugin/ and expands CLAUDE_PLUGIN_ROOT), both sit in the same
// tmux window on the playground computer, and the runner wakes either the same way (it types into tmux). What differs:
// how each is installed there, how it is started in Everything mode, and where it keeps a conversation.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export type Driver = "claude" | "codex";
export const DRIVERS: Driver[] = ["claude", "codex"];
export const driverName = (d: Driver) => (d === "codex" ? "Codex" : "Claude Code");

/** The driver from the MCP client's name: Codex says codex-mcp-client; anything else is taken for Claude Code. */
export const driverOfClient = (clientName?: string): Driver => (/codex/i.test(clientName ?? "") ? "codex" : "claude");

/** On the playground computer: installs the driver if it isn't there, and prints its version. */
export function installDriverCommand(d: Driver): string {
  if (d === "codex") return "command -v codex >/dev/null || npm install -g --silent @openai/codex >/dev/null; codex --version";
  return "command -v claude >/dev/null || (curl -fsSL https://claude.ai/install.sh | bash) && ln -sf /root/.local/bin/claude /usr/local/bin/claude && claude --version";
}

/** How the driver signs in the first time on the playground computer, in words for the user. */
export const signInWords = (d: Driver) => (d === "codex" ? "sign in to Codex when it asks (it offers a device code)" : "type /login there the first time");

/** The driver in Everything mode: it runs commands without asking (the playground computer holds no keys). */
export function everythingCommand(d: Driver, args: string[]): string {
  return d === "codex" ? ["codex", "--dangerously-bypass-approvals-and-sandbox", ...args].join(" ") : ["claude", "--dangerously-skip-permissions", ...args].join(" ");
}

/** Resume one conversation by id, or continue the newest one in this folder. */
export const resumeArgs = (d: Driver, id: string) => (d === "codex" ? ["resume", id] : ["--resume", id]);
export const continueArgs = (d: Driver) => (d === "codex" ? ["resume", "--last"] : ["--continue"]);

/**
 * Codex keeps each conversation in ~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl; its first line says the folder
 * it ran in. The newest one for this repo, with the path under sessions/ it must keep on the playground computer.
 */
export function currentCodexSession(repoDir: string, home = homedir()): { id: string; file: string; relative: string } | undefined {
  const root = join(process.env.CODEX_HOME ?? join(home, ".codex"), "sessions");
  if (!existsSync(root)) return undefined;
  const want = resolve(repoDir);
  const files: Array<{ file: string; at: number }> = [];
  const walk = (dir: string, depth: number) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory() && depth < 3) walk(p, depth + 1);
      else if (e.isFile() && /^rollout-.*\.jsonl$/.test(e.name)) files.push({ file: p, at: statSync(p).mtimeMs });
    }
  };
  walk(root, 0);
  for (const { file } of files.sort((a, b) => b.at - a.at)) {
    const first = readFileSync(file, "utf8").split("\n", 1)[0];
    try {
      const meta = JSON.parse(first) as { payload?: { id?: string; cwd?: string } };
      if (meta.payload?.cwd && resolve(meta.payload.cwd) === want && meta.payload.id) return { id: meta.payload.id, file, relative: file.slice(root.length + 1) };
    } catch {
      // not a session file we can read
    }
  }
  return undefined;
}
