// Warns when the agent's dependencies aren't pinned: the agent computer installs the newest versions, which can
// differ from what the developer runs (found in M5: an unpinned openai-agents broke the airline agent's handoffs).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SKIP = new Set(["node_modules", ".venv", "venv", ".git", "dist", "build", "__pycache__"]);

function files(dir: string, depth: number, out: string[] = []): string[] {
  if (depth < 0) return out;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, depth - 1, out);
    else out.push(path);
  }
  return out;
}

export function dependencyWarnings(repo: string): string[] {
  const warnings: string[] = [];
  for (const file of files(repo, 2)) {
    const rel = relative(repo, file);
    if (/(^|\/)requirements[^/]*\.txt$/.test(rel)) {
      const loose = readFileSync(file, "utf8")
        .split("\n")
        .map((l) => l.replace(/#.*/, "").trim())
        .filter((l) => l && !l.startsWith("-") && !l.includes("=="));
      if (loose.length)
        warnings.push(
          `${rel}: ${loose.length} package(s) without an exact version (${loose.slice(0, 5).join(", ")}); the agent computer installs the newest ones, which may behave differently from your machine. Pin them (pip freeze) for repeatable tests`,
        );
    }
    if (rel.endsWith("package.json") && !rel.includes("node_modules")) {
      const dir = file.slice(0, -"package.json".length);
      if (!["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock"].some((lock) => existsSync(join(dir, lock)))) {
        warnings.push(`${rel}: no lockfile next to it, so the agent computer may install newer versions than your machine`);
      }
    }
  }
  return warnings;
}
