// The agent's repo as one tar file: tracked files plus new files git doesn't ignore, so uncommitted
// changes go along and node_modules, .env and build output don't. Open Mic's own files (the adapter, the plans, the
// seed data) go along too: git is told to ignore them, but the computers on Runta need them.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A playground's results stay on the computer that made them. */
const RESULTS = /^\.open-mic\/[^/]+\/state\//;

/** Open Mic's own files in the repo, whatever git thinks of them. */
function ownFiles(repoDir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(join(repoDir, rel), { withFileTypes: true })) {
      const path = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) out.push(path);
    }
  };
  if (existsSync(join(repoDir, ".open-mic"))) walk(".open-mic");
  if (existsSync(join(repoDir, "open-mic.yaml"))) out.push("open-mic.yaml");
  return out;
}

export function repoFiles(repoDir: string): string[] {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: repoDir, encoding: "utf8" });
  return [...new Set([...out.split("\0").filter(Boolean), ...ownFiles(repoDir)])].filter((f) => !RESULTS.test(f));
}

/** Never upload these, even when a repo forgets to ignore them. */
const NEVER = [/(^|\/)\.env(\.|$)/, /(^|\/)\.git\//];

export function repoArchive(repoDir: string): { path: string; files: string[] } {
  const files = repoFiles(repoDir).filter((f) => !NEVER.some((re) => re.test(f)) || f.endsWith(".env.example"));
  const path = join(mkdtempSync(join(tmpdir(), "open-mic-repo-")), "repo.tgz");
  execFileSync("tar", ["--no-xattrs", "-czf", path, "--null", "-T", "-"], { cwd: repoDir, input: files.join("\0"), env: { ...process.env, COPYFILE_DISABLE: "1" } });
  return { path, files };
}
