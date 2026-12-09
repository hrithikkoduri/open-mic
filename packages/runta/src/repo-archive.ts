// The agent's repo as one tar file: tracked files plus new files git doesn't ignore, so uncommitted
// changes go along and node_modules, .env and build output don't.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function repoFiles(repoDir: string): string[] {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: repoDir, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

/** Never upload these, even when a repo forgets to ignore them. */
const NEVER = [/(^|\/)\.env(\.|$)/, /(^|\/)\.git\//];

export function repoArchive(repoDir: string): { path: string; files: string[] } {
  const files = repoFiles(repoDir).filter((f) => !NEVER.some((re) => re.test(f)) || f.endsWith(".env.example"));
  const path = join(mkdtempSync(join(tmpdir(), "open-mic-repo-")), "repo.tgz");
  execFileSync("tar", ["--no-xattrs", "-czf", path, "--null", "-T", "-"], { cwd: repoDir, input: files.join("\0"), env: { ...process.env, COPYFILE_DISABLE: "1" } });
  return { path, files };
}
