// Open Mic's own files in the user's repo: how to run the agent, the audit, the adapter, each playground's plan, its
// seed data and its results. They are the testing, not the agent. They never go into a commit, so the pull request a
// run ends in holds the fixes to the agent and nothing else.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

/** Paths from the repo's root. */
export const OWN_PATHS = [".open-mic", "open-mic.yaml", "OPEN_MIC_REPORT.md"] as const;

/** Whether a path (from the repo's root) is one of Open Mic's own files. */
export const isOwnPath = (path: string) => OWN_PATHS.some((own) => path === own || path.startsWith(`${own}/`));

const EXCLUDES = ["/.open-mic/", "/open-mic.yaml", "/OPEN_MIC_REPORT.md"];
const HEADER = "# Open Mic's own files: they stay out of commits (https://open-mic.dev)";

/** This clone's own ignore file. In a worktree `.git` is a file that points at the real folder. */
function excludeFile(repo: string): string | undefined {
  const dotGit = join(repo, ".git");
  if (!existsSync(dotGit)) return undefined;
  const pointer = /^gitdir: (.+)$/m.exec(tryRead(dotGit) ?? "")?.[1];
  if (!pointer) return join(dotGit, "info", "exclude");
  const gitDir = isAbsolute(pointer) ? pointer : resolve(repo, pointer);
  const common = tryRead(join(gitDir, "commondir"))?.trim();
  return join(common ? resolve(gitDir, common) : gitDir, "info", "exclude");
}

function tryRead(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined; // a folder, or not there
  }
}

/**
 * Tells git, in this clone only, to leave Open Mic's files alone. It writes .git/info/exclude, never the repo's
 * .gitignore: the user's repo is not changed for our sake. Safe to call again; does nothing outside a git repo.
 */
export function keepOutOfGit(repo: string): void {
  const file = excludeFile(repo);
  if (!file) return;
  const had = tryRead(file) ?? "";
  const lines = had.split("\n");
  const missing = EXCLUDES.filter((line) => !lines.includes(line));
  if (!missing.length) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${had}${had && !had.endsWith("\n") ? "\n" : ""}${lines.includes(HEADER) ? "" : `${HEADER}\n`}${missing.join("\n")}\n`);
}
