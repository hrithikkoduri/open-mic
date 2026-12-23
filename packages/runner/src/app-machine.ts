// Is this computer ready for Open Mic? Asked by the desktop app's setup screen, as JSON (apps/desktop):
//   open-mic machine --json             what is installed and what is missing
//   open-mic machine --json --install   first adds Open Mic to Claude Code and Codex (as `open-mic setup` does)
//   open-mic machine --json --repair    adds it only to an agent where it isn't working (one installed since)
// The app carries Open Mic and Node itself; what it can't carry is the coding agent (Claude Code or Codex) and git.
import { execFileSync } from "node:child_process";
import { claudeCodeProblem, claudeInstalled, installPlugin } from "./claude-setup.ts";
import { codexInstalled, codexProblem, installCodexPlugin } from "./codex-setup.ts";
import { packageRoot, version } from "./package-root.ts";

export interface AgentCheck {
  installed: boolean;
  version?: string;
  /** Why Open Mic isn't working inside it; undefined when it is. */
  problem?: string;
}
export interface Machine {
  version: string;
  claude: AgentCheck;
  codex: AgentCheck;
  git: boolean;
  /** One agent has Open Mic working in it, and git is here. */
  ready: boolean;
}

const firstLine = (cmd: string, ...args: string[]): string | undefined => {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .trim()
      .split("\n")[0];
  } catch {
    return undefined;
  }
};

/** On a Mac, /usr/bin/git is a stand-in until Apple's developer tools are installed: asking it anything opens Apple's install window. */
export function gitInstalled(platform = process.platform, run = firstLine): boolean {
  if (platform === "darwin" && run("which", "git") === "/usr/bin/git") return run("xcode-select", "-p") !== undefined;
  return run("git", "--version") !== undefined;
}

export function readiness(m: Omit<Machine, "ready">): boolean {
  const works = (a: AgentCheck) => a.installed && !a.problem;
  return m.git && (works(m.claude) || works(m.codex));
}

export async function machine(add: "no" | "all" | "broken"): Promise<Machine> {
  const root = packageRoot();
  const claude: AgentCheck = { installed: claudeInstalled() };
  const codex: AgentCheck = { installed: codexInstalled() };
  if (claude.installed) {
    claude.version = firstLine("claude", "--version");
    try {
      if (add === "all") installPlugin(root);
      claude.problem = await claudeCodeProblem(root);
      if (add === "broken" && claude.problem) {
        installPlugin(root);
        claude.problem = await claudeCodeProblem(root);
      }
    } catch (err) {
      claude.problem = (err as Error).message;
    }
  }
  if (codex.installed) {
    codex.version = firstLine("codex", "--version");
    try {
      if (add === "all") installCodexPlugin(root);
      codex.problem = codexProblem();
      if (add === "broken" && codex.problem) {
        installCodexPlugin(root);
        codex.problem = codexProblem();
      }
    } catch (err) {
      codex.problem = (err as Error).message;
    }
  }
  const facts = { version: version(), claude, codex, git: gitInstalled() };
  return { ...facts, ready: readiness(facts) };
}

export async function machineJson() {
  console.log(JSON.stringify(await machine(process.argv.includes("--install") ? "all" : process.argv.includes("--repair") ? "broken" : "no")));
}
