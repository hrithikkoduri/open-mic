// The zero-signup audit's outside hosts (SPEC §5.7): every host the code names in a URL, outside comments. Only what is
// the same in any repo is decided here: a URL is a URL, LLM providers' hosts are fixed, and some domains are reserved for
// tests. Which hosts the agent really calls (and which are docs, UI assets or test servers) is Claude Code's call, from
// reading the code: agents are built in too many ways for a pattern to tell.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { committableFiles, TEST_FILE } from "./secrets.ts";

const CODE = /\.(py|ts|tsx|js|mjs|cjs|jsx|go|rb|java|kt|rs|cs|php|swift)$/;
const SKIP = /(^|\/)(node_modules|\.venv|venv|dist|build|\.next|vendor|__pycache__)\//;
const URL_HOST = /https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?::\d+)?/gi;
/** Comment lines: a URL there is a link, not a call. */
const COMMENT = /^\s*(?:\/\/|#|\*|\/\*)/;
/** Reserved for tests and docs (RFC 2606, RFC 6761): never a real service. */
const RESERVED = /(^|\.)(example|test|invalid|localhost)$|(^|\.)example\.(com|org|net)$/;

export const LLM_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "api.mistral.ai",
  "api.groq.com",
  "openrouter.ai",
  "api.together.xyz",
  "api.deepseek.com",
  "api.cohere.ai",
  "api.cohere.com",
  "api.fireworks.ai",
  "api.x.ai",
]);

export interface Host {
  host: string;
  files: string[];
  /** Named only in test files or fixtures. */
  tests_only: boolean;
}

export interface Hosts {
  code_files: number;
  /** LLM provider hosts named in the code. */
  llm_hosts: string[];
  /** Every other host named in a URL: candidates, for Claude Code to sort into real calls and the rest. */
  other_hosts: Host[];
}

export function outsideHosts(repo: string): Hosts {
  const code = committableFiles(repo).filter((f) => CODE.test(f) && !SKIP.test(f));
  const llm = new Set<string>();
  const hosts = new Map<string, Set<string>>();
  for (const file of code) {
    let text: string;
    try {
      if (statSync(join(repo, file)).size > 1_000_000) continue;
      text = readFileSync(join(repo, file), "utf8");
    } catch {
      continue;
    }
    const calls = text
      .split("\n")
      .filter((l) => !COMMENT.test(l))
      .join("\n");
    for (const m of calls.matchAll(URL_HOST)) {
      const host = m[1].toLowerCase();
      if (LLM_HOSTS.has(host)) llm.add(host);
      else if (!RESERVED.test(host) && !/^(localhost|127\.)/.test(host)) hosts.set(host, (hosts.get(host) ?? new Set()).add(file));
    }
  }
  return {
    code_files: code.length,
    llm_hosts: [...llm].sort(),
    other_hosts: [...hosts]
      .map(([host, f]) => ({ host, files: [...f].sort(), tests_only: [...f].every((x) => TEST_FILE.test(x)) }))
      .sort((a, b) => Number(a.tests_only) - Number(b.tests_only) || a.host.localeCompare(b.host)),
  };
}
