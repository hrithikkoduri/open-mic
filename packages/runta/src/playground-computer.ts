// setup_playground_computer (SPEC §3.1, §3.2 `own` host): the user's Claude Code moves here and drives rounds.
// Installs Node, Claude Code, our MCP (single-file bundles), apl and the skill; copies the agent's repo with its
// git history; and lets our tools reach the Runta API with the user's token swapped in at Runta's gateway, so the
// token never exists on this computer (tested 2026-12-08: "stub" → 401 without the rule, 200 with it).
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { playgroundBranch, type PlaygroundRef } from "@agent-playground/core";
import { installNodeCommand } from "./agent-computer.ts";
import { loadRuntaToken } from "./credentials.ts";
import { computerName, type Account } from "./playground.ts";
import { repoFiles } from "./repo-archive.ts";
import { mustSh, sh, type RuntimeLike } from "./shell.ts";

export const TOOLS_DIR = "/opt/agent-playground";
export const RUNTA_TOKEN_SECRET = "agent-playground-runta";
const USABLE = ["running", "suspended", "paused", "creating"];

export interface PlaygroundSetup {
  playground: string;
  playground_computer: string;
  runtime_id: string;
  repo_path: string;
  /** The branch the round commits go on. */
  branch: string;
  repo_copied: boolean;
  steps: Array<{ step: string; seconds: number }>;
  next: string;
}

export const playgroundRepoPath = (repoDir: string) => `/work/${basename(resolve(repoDir))}`;

/** The repo with its git history: tracked files, new files git doesn't ignore, and .git. Never .env. */
function repoWithHistory(repoDir: string): string {
  const files = repoFiles(repoDir).filter((f) => !/(^|\/)\.env(\.|$)/.test(f) || f.endsWith(".env.example"));
  const path = join(mkdtempSync(join(tmpdir(), "apl-pg-")), "repo.tgz");
  execFileSync("tar", ["--no-xattrs", "-czf", path, "--null", "-T", "-"], { cwd: repoDir, input: [...files, ".git"].join("\0"), env: { ...process.env, COPYFILE_DISABLE: "1" } });
  return path;
}

/** macOS tar adds Apple file attributes that Linux tar warns about; leave them out. */
const tarEnv = { ...process.env, COPYFILE_DISABLE: "1" };

/** dist/{apl,apl-mcp,apl-harness}.mjs and skills/agent-playground/, at the same paths under TOOLS_DIR. */
function tools(distDir: string, skillsDir: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "apl-tools-")), "tools.tgz");
  const skillsRoot = join(skillsDir, "..", "..");
  execFileSync("tar", ["--no-xattrs", "-czf", path, "-C", join(distDir, ".."), "dist/apl.mjs", "dist/apl-mcp.mjs", "dist/apl-harness.mjs", "-C", skillsRoot, `skills/${basename(skillsDir)}`], {
    env: tarEnv,
  });
  return path;
}

const gitConfig = (repoDir: string, key: string) => {
  try {
    return execFileSync("git", ["config", key], { cwd: repoDir, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

export async function setupPlaygroundComputer(
  acct: Account,
  pg: PlaygroundRef,
  { distDir, skillsDir, log }: { distDir: string; skillsDir: string; log?: (s: string) => void },
): Promise<PlaygroundSetup> {
  const steps: PlaygroundSetup["steps"] = [];
  const step = async <T>(label: string, run: () => Promise<T>): Promise<T> => {
    const t = Date.now();
    log?.(label);
    const r = await run();
    steps.push({ step: label, seconds: Math.round((Date.now() - t) / 100) / 10 });
    return r;
  };
  const repoDir = pg.repo;
  const name = computerName("playground", pg);
  const repoPath = playgroundRepoPath(repoDir);
  const branch = playgroundBranch(pg.name);

  const rt = await step("find or create the playground computer", async () => {
    const found = (await acct.runta.runtimes.list(USABLE)).find((r) => r.name === name);
    return (found ?? (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 }))) as unknown as RuntimeLike;
  });
  await step("keep it awake, network open", async () => {
    await rt.updateIdleSuspendAfterSecs(null);
    await rt.egress.setPolicy({ mode: "denylist", allowedHosts: [], deniedHosts: [] });
  });
  await step("swap in the Runta token for api.runta.com", async () => {
    const secret = await acct.runta.secrets.set(RUNTA_TOKEN_SECRET, loadRuntaToken());
    await acct.rest.patchRuntime(rt.id, {
      secret_configuration: [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.runta.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }],
    });
  });
  await step("install Node", () => mustSh(rt, installNodeCommand, 300, "installing Node"));
  await step("install Claude Code", () =>
    mustSh(
      rt,
      "command -v claude >/dev/null || (curl -fsSL https://claude.ai/install.sh | bash) && ln -sf /root/.local/bin/claude /usr/local/bin/claude && claude --version",
      600,
      "installing Claude Code",
    ),
  );
  await step("install our MCP, apl and the skill", async () => {
    await rt.files.upload(tools(distDir, skillsDir), "/tmp/apl-tools.tgz");
    await mustSh(
      rt,
      [
        `mkdir -p ${TOOLS_DIR} && tar -xzf /tmp/apl-tools.tgz -C ${TOOLS_DIR} && rm /tmp/apl-tools.tgz`,
        `printf '#!/bin/sh\\nexec node ${TOOLS_DIR}/dist/apl.mjs "$@"\\n' > /usr/local/bin/apl && chmod +x /usr/local/bin/apl`,
        `printf 'export RUNTA_TOKEN=stub\\nexport APL_HARNESS_BUNDLE=${TOOLS_DIR}/dist/apl-harness.mjs\\nexport PATH=/root/.local/bin:$PATH\\n' > /etc/profile.d/agent-playground.sh`,
        "claude mcp remove -s user agent-playground >/dev/null 2>&1 || true",
        `claude mcp add -s user agent-playground -e RUNTA_TOKEN=stub -e APL_HARNESS_BUNDLE=${TOOLS_DIR}/dist/apl-harness.mjs -- node ${TOOLS_DIR}/dist/apl-mcp.mjs`,
        "RUNTA_TOKEN=stub apl install-skill",
      ].join(" && "),
      120,
      "installing our tools",
    );
  });
  const repoCopied = await step("copy the agent's repo with its git history", async () => {
    // Once Claude Code works here, this copy is the one that changes; never overwrite it.
    if ((await sh(rt, `test -d ${repoPath}/.git`)).code === 0) return false;
    await rt.files.upload(repoWithHistory(repoDir), "/tmp/apl-repo.tgz");
    // --no-same-owner: owned by root here, or git refuses the folder ("not in a git directory").
    await mustSh(rt, `mkdir -p ${repoPath} && tar --no-same-owner -xzf /tmp/apl-repo.tgz -C ${repoPath} && rm /tmp/apl-repo.tgz`, 300, "unpacking the repo");
    return true;
  });
  await step("git identity and the playground's branch", async () => {
    const name = gitConfig(repoDir, "user.name").replace(/'/g, "");
    const email = gitConfig(repoDir, "user.email").replace(/'/g, "");
    await mustSh(
      rt,
      [
        `chown -R root:root ${repoPath}`,
        ...(name ? [`git -C ${repoPath} config user.name '${name}'`] : []),
        ...(email ? [`git -C ${repoPath} config user.email '${email}'`] : []),
        // A fresh copy starts the branch from what the laptop had, uncommitted plan included. Later runs leave
        // whatever branch Claude Code is on alone.
        ...(repoCopied ? [`git -C ${repoPath} checkout -q -B ${branch}`] : [`(git -C ${repoPath} rev-parse -q --verify refs/heads/${branch} >/dev/null || git -C ${repoPath} branch ${branch})`]),
        `git -C ${repoPath} log --oneline -1`,
      ].join(" && "),
      120,
      "setting the git identity",
    );
  });
  await step("check our tools reach Runta from here", async () => {
    const status = await sh(rt, `. /etc/profile.d/agent-playground.sh && cd ${repoPath} && apl status`, 60);
    if (status.code !== 0 || !status.out.includes("signed in")) throw new Error(`apl status on the playground computer failed: ${(status.err || status.out).slice(-500)}`);
  });
  return {
    playground: pg.name,
    playground_computer: name,
    runtime_id: rt.id,
    repo_path: repoPath,
    branch,
    repo_copied: repoCopied,
    steps,
    next: `The user runs \`apl connect ${pg.name}\` in their terminal to open Claude Code on the playground computer (and signs in to Claude there once).`,
  };
}
