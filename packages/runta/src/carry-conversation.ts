// Carrying the laptop conversation to the playground computer (SPEC §2 step 4). Claude Code keeps each conversation
// in ~/.claude/projects/<folder path, every non-alphanumeric character as "-">/<id>.jsonl, and `claude --resume <id>`
// finds it there from any folder (tested 2026-12-08, including a conversation cut off mid tool call).
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { playgroundBranch } from "@agent-playground/core";

export const projectsDirName = (folder: string) => folder.replace(/[^a-zA-Z0-9]/g, "-");
export const projectsDir = (folder: string, home = homedir()) => join(home, ".claude", "projects", projectsDirName(folder));

/** The conversation Claude Code is writing in this repo now: the newest .jsonl in its projects folder. */
export function currentConversation(repoDir: string, home = homedir()): { id: string; file: string } | undefined {
  const folders = new Set([resolve(repoDir), ...(existsSync(repoDir) ? [realpathSync(repoDir)] : [])]);
  const files = [...folders]
    .map((f) => projectsDir(f, home))
    .filter((d) => existsSync(d))
    .flatMap((d) =>
      readdirSync(d)
        .filter((n) => n.endsWith(".jsonl"))
        .map((n) => join(d, n)),
    )
    .map((file) => ({ file, at: statSync(file).mtimeMs }))
    .sort((a, b) => b.at - a.at);
  const newest = files[0];
  return newest && { id: newest.file.replace(/^.*\//, "").replace(/\.jsonl$/, ""), file: newest.file };
}

export const CLAUDE_LAUNCH = "/opt/agent-playground/start-claude.sh";
export const CLAUDE_STARTED = "/opt/agent-playground/claude-started";
export const TMUX_SESSION = "agent-playground";

/** What the playground Claude is told when it first starts. */
export const firstPrompt = (playground: string, repoPath: string) =>
  `agent playground: setup_playground_computer finished. You are now Claude Code on the playground computer for the playground ${playground}, in ${repoPath} on branch ${playgroundBranch(playground)}. Call rounds_guide and follow it.`;

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * The script tmux runs: the first time, Claude Code resumes the laptop conversation (or starts fresh) with the first
 * prompt; after that, it continues the latest conversation in the repo, so quitting and reconnecting loses nothing.
 * Everything mode (--dangerously-skip-permissions): the user approves the plan once and the rounds run without
 * stopping to ask. Safe because this computer holds no keys and its Runta token only reaches its own agent computer.
 * Claude Code allows the mode as root only with IS_SANDBOX=1.
 */
export function claudeLaunchScript({ playground, repoPath, conversationId }: { playground: string; repoPath: string; conversationId?: string }) {
  const first = ["claude", "--dangerously-skip-permissions", ...(conversationId ? ["--resume", conversationId] : []), shellQuote(firstPrompt(playground, repoPath))].join(" ");
  return [
    "#!/bin/bash -l",
    "# Written by setup_playground_computer; tmux runs it when the user connects (apl connect).",
    `cd ${shellQuote(repoPath)}`,
    "export IS_SANDBOX=1",
    `if [ -e ${CLAUDE_STARTED} ]; then exec claude --dangerously-skip-permissions --continue; fi`,
    `touch ${CLAUDE_STARTED}`,
    `exec ${first}`,
    "",
  ].join("\n");
}

/** tmux on the playground computer: a long scrollback and a status line saying where you are and how to leave. */
export const tmuxConf = (playground: string) =>
  [
    "set -g history-limit 50000",
    "set -g status-style bg=colour236,fg=colour250",
    `set -g status-left ' Agent Playground · ${playground} '`,
    "set -g status-left-length 60",
    "set -g status-right ' leave it running: Ctrl-b then d · back: apl connect '",
    "set -g status-right-length 70",
    "",
  ].join("\n");
