// The zero-signup audit's secrets scan (SPEC §5.7): API keys and private keys in the files git would commit and in the
// whole git history. Values are always masked; a full key never leaves this function.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Most specific first: an Anthropic key also starts with "sk-". */
const KINDS: Array<[string, RegExp]> = [
  // A boundary before "sk-": CSS like "mask-image-..." in a build file contains "sk-" (found 2026-12-08).
  ["Anthropic API key", /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,}/g],
  ["OpenAI API key", /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g],
  ["Runta token", /\brt_[A-Za-z0-9]{6,12}_[A-Za-z0-9]{24,}\b/g],
  ["GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/g],
  ["AWS access key id", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["Slack token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
  ["Stripe live key", /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/g],
  ["Private key", /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g],
];

/** Things that look like keys but are placeholders. */
const PLACEHOLDER = /x{4,}|your|example|placeholder|dummy|stub|test[_-]?key|\.\.\.|<|>|\*{3,}/i;

export interface FoundSecret {
  kind: string;
  /** First 6 characters … last 2: enough to recognise and rotate it, never enough to use it. */
  masked: string;
  file: string;
  line?: number;
  /** In a file git would commit now; only in the git history (removed, but anyone with the repo can still read it); or in a .env file git doesn't ignore. */
  where: "code" | "history" | "unignored env file";
  commit?: string;
}

export const mask = (value: string) => (value.startsWith("-----BEGIN") ? value : `${value.slice(0, 6)}…${value.slice(-2)}`);

/** Every key-like value in a text, with its line. */
export function findSecrets(text: string): Array<{ kind: string; value: string; line: number }> {
  const found: Array<{ kind: string; value: string; line: number }> = [];
  const seen = new Set<string>();
  text.split("\n").forEach((lineText, i) => {
    for (const [kind, re] of KINDS)
      for (const m of lineText.matchAll(re)) {
        const value = m[0];
        if (PLACEHOLDER.test(value) || [...seen].some((s) => s.includes(value))) continue;
        // A real key mixes letters and digits; words joined by hyphens don't.
        if (!value.startsWith("-----") && !(/\d/.test(value) && /[A-Za-z]/.test(value.replace(/^[a-z]+[-_]/, "")))) continue;
        seen.add(value);
        found.push({ kind, value, line: i + 1 });
      }
  });
  return found;
}

const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|woff2?|ttf|mp4|mov|lock)$/i;
const ENV_FILE = /(^|\/)\.env(\.|$)/;
const ENV_EXAMPLE = /\.(example|sample|template)$/;

/** Files git would commit (tracked, plus new files it doesn't ignore). */
export function committableFiles(repo: string): string[] {
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: repo, encoding: "utf8" }).split("\0").filter(Boolean);
}

export function scanSecrets(repo: string, { historyBytes = 50_000_000 }: { historyBytes?: number } = {}): FoundSecret[] {
  const out: FoundSecret[] = [];
  const tracked = new Set(execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" }).split("\0").filter(Boolean));
  for (const file of committableFiles(repo)) {
    if (BINARY.test(file)) continue;
    let text: string;
    try {
      if (statSync(join(repo, file)).size > 2_000_000) continue;
      text = readFileSync(join(repo, file), "utf8");
    } catch {
      continue;
    }
    const where = ENV_FILE.test(file) && !ENV_EXAMPLE.test(file) && !tracked.has(file) ? "unignored env file" : "code";
    for (const s of findSecrets(text)) out.push({ kind: s.kind, masked: mask(s.value), file, line: s.line, where });
  }
  // Added lines across all history: a key removed later is still readable by anyone with the repo.
  const inCode = new Set(out.map((s) => s.masked));
  let log = "";
  try {
    log = execFileSync("git", ["log", "--all", "-p", "--no-color", "-U0", "--format=commit %h"], { cwd: repo, encoding: "utf8", maxBuffer: historyBytes });
  } catch {
    // a repo with no commits, or history larger than historyBytes: the code scan still stands
  }
  let commit = "";
  let file = "";
  const seen = new Set<string>();
  for (const line of log.split("\n")) {
    if (line.startsWith("commit ")) commit = line.slice(7);
    else if (line.startsWith("+++ b/")) file = line.slice(6);
    else if (line.startsWith("+") && !line.startsWith("+++"))
      for (const s of findSecrets(line.slice(1))) {
        const m = mask(s.value);
        if (inCode.has(m) || seen.has(m)) continue;
        seen.add(m);
        out.push({ kind: s.kind, masked: m, file, where: "history", commit });
      }
  }
  return out;
}
