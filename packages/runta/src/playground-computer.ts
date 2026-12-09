// setup_playground_computer (SPEC §3.1, §3.2 `own` host): the user's Claude Code moves here and drives rounds.
// Installs Node, Claude Code, our MCP (single-file bundles), apl and the skill; copies the agent's repo with its
// git history; and lets our tools reach the Runta API with the user's token swapped in at Runta's gateway, so the
// token never exists on this computer (tested 2026-12-08: "stub" → 401 without the rule, 200 with it). It also
// starts the progress page on the public port, carries the laptop conversation over, and readies tmux so
// `apl connect` opens (or reattaches to) Claude Code there.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { playgroundBranch, type PlaygroundRef } from "@agent-playground/core";
import { installNodeCommand } from "./agent-computer.ts";
import { CLAUDE_LAUNCH, claudeLaunchScript, currentConversation, projectsDirName, tmuxConf } from "./carry-conversation.ts";
import { baseBranch, bindGithubRepo, GITHUB_FILE, githubBranches, githubConnectLink, githubRepoOf, runtaGithubRepo, type PlaygroundGithub } from "./github.ts";
import { loadRuntaToken } from "./credentials.ts";
import { agentComputerName, computerName, createAgentComputer, endpointsFor, keyStatus, PINNED_FILE, readAgentConfig, type Account } from "./playground.ts";
import { newProgressToken, PROGRESS_FILE, PROGRESS_PORT, progressUrl } from "./progress-link.ts";
import { repoFiles } from "./repo-archive.ts";
import { mustSh, sh, startUnit, waitUntil, type RuntimeLike } from "./shell.ts";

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
  /** The progress page link (it holds the secret token). */
  progress_page: string;
  /** Where the PR goes, or why there won't be one yet. */
  github: { repo: string; base_branch: string } | { needs_connecting: string; link: string } | { none: string };
  /** The laptop conversation Claude Code resumes there, when one was found and copied this time. */
  conversation_carried?: string;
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

/** dist/{apl,apl-mcp,apl-harness}.mjs, package.json (apl reads its version there), skills/agent-playground/ and the plugin files (apl setup installs them as a Claude Code plugin), at the same paths under TOOLS_DIR. */
function tools(distDir: string, skillsDir: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "apl-tools-")), "tools.tgz");
  const skillsRoot = join(skillsDir, "..", "..");
  execFileSync(
    "tar",
    [
      "--no-xattrs",
      "-czf",
      path,
      "-C",
      join(distDir, ".."),
      "dist/apl.mjs",
      "dist/apl-mcp.mjs",
      "dist/apl-harness.mjs",
      "package.json",
      ".claude-plugin",
      ".mcp.json",
      "-C",
      skillsRoot,
      `skills/${basename(skillsDir)}`,
    ],
    {
      env: tarEnv,
    },
  );
  return path;
}

/** Puts text in a file on the computer (via a local temp file, so no shell quoting). */
async function putFile(rt: RuntimeLike, remotePath: string, text: string, mode = "644") {
  const local = join(mkdtempSync(join(tmpdir(), "apl-put-")), "file");
  writeFileSync(local, text);
  await rt.files.upload(local, `${remotePath}.tmp`);
  await mustSh(rt, `chmod ${mode} ${remotePath}.tmp && mv ${remotePath}.tmp ${remotePath}`);
}

const gitConfig = (repoDir: string, key: string) => {
  try {
    return execFileSync("git", ["config", key], { cwd: repoDir, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

/** Why each setup step happens, in plain words: the panel shows them beside the steps. */
export const SETUP_WHY: Record<string, string> = {
  "find or create the playground computer": "where Claude Code works from now on, so it keeps going when your laptop sleeps",
  "keep it awake, network open": "so it never sleeps mid-run, and can install what it needs",
  "create your agent's computer": "a separate, locked-down computer, so your agent is tested apart from what fixes it",
  "give it the Runta token for its agent computer only": "it can reach your agent's computer and nothing else in your account",
  "install Node": "the test harness and our tools run on it",
  "install Claude Code": "the same Claude Code, carrying this conversation on",
  "install tmux": "keeps Claude Code running when you disconnect",
  "install our MCP, apl and the skill": "the Agent Playground tools Claude Code uses there",
  "copy the agent's repo with its git history": "fixes are made on a branch of your repo, ready for the pull request",
  "git identity and the playground's branch": "commits come from you, on agent-playground/<playground>",
  "check the token reaches the agent computer and nothing else": "proves the limit holds before anything runs",
  "connect the GitHub repo for the PR": "so the fixes can come back to you as a pull request",
  "start the progress page": "a private page where you can watch every test conversation",
  "carry this conversation over, ready Claude Code in tmux": "so Claude Code there knows everything you agreed here",
};

export async function setupPlaygroundComputer(
  acct: Account,
  pg: PlaygroundRef,
  { distDir, skillsDir, log, withoutPr }: { distDir: string; skillsDir: string; log?: (s: string) => void; withoutPr?: boolean },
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
    // Runta sets a computer's public ports only when it is created.
    if (found && !found.cachedInfo.ingressSpecs.some((i) => i.runtimePort === PROGRESS_PORT))
      throw new Error(`${name} was made without the progress page port ${PROGRESS_PORT}, and Runta can't add one later: delete it, then run setup_playground_computer again`);
    return (found ??
      (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000, ingressSpecs: [{ protocol: "http", runtimePort: PROGRESS_PORT }] }))) as unknown as RuntimeLike;
  });
  await step("keep it awake, network open", async () => {
    await rt.updateIdleSuspendAfterSecs(null);
    await rt.egress.setPolicy({ mode: "denylist", allowedHosts: [], deniedHosts: [] });
  });
  // The playground Claude runs commands without asking (Everything mode), so the Runta token it gets is good only
  // for this playground's agent computer: Runta's gateway adds it to requests for that computer's paths and to
  // nothing else (tested 2026-12-08: 200 there; 401 for another computer, the computer list and secrets).
  const agent = await step("create your agent's computer", async () => {
    const found = await createAgentComputer(acct, pg); // empty: the playground computer installs the agent on it
    const keys = await keyStatus(
      acct,
      endpointsFor(readAgentConfig(repoDir), pg).map((e) => e.name),
    );
    const secret_ids = Object.fromEntries(Object.entries(keys).filter((e): e is [string, string] => Boolean(e[1])));
    return { name: agentComputerName(pg), id: found.id, secret_ids };
  });
  await step("give it the Runta token for its agent computer only", async () => {
    const secret = await acct.runta.secrets.set(RUNTA_TOKEN_SECRET, loadRuntaToken());
    await acct.rest.patchRuntime(rt.id, {
      secret_configuration: [
        {
          secret_id: secret.id,
          egress_rules: [{ host_pattern: "api.runta.com", path_pattern: `/v2/runtimes/${agent.id}*`, action: "header", name: "Authorization", value_template: "Bearer ${secret}" }],
        },
      ],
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
  await step("install tmux", () =>
    mustSh(rt, "command -v tmux >/dev/null || apt-get install -y -qq tmux >/dev/null 2>&1 || (apt-get update -qq && apt-get install -y -qq tmux >/dev/null)", 300, "installing tmux"),
  );
  await step("install our MCP, apl and the skill", async () => {
    await rt.files.upload(tools(distDir, skillsDir), "/tmp/apl-tools.tgz");
    await mustSh(
      rt,
      [
        `mkdir -p ${TOOLS_DIR} && tar -xzf /tmp/apl-tools.tgz -C ${TOOLS_DIR} && rm /tmp/apl-tools.tgz`,
        `printf '#!/bin/sh\\nexec node ${TOOLS_DIR}/dist/apl.mjs "$@"\\n' > /usr/local/bin/apl && chmod +x /usr/local/bin/apl`,
        `printf 'export RUNTA_TOKEN=stub\\nexport APL_HARNESS_BUNDLE=${TOOLS_DIR}/dist/apl-harness.mjs\\nexport PATH=/root/.local/bin:$PATH\\n' > /etc/profile.d/agent-playground.sh`,
        // The MCP gets RUNTA_TOKEN=stub from the profile above: Claude Code starts in a login shell (start-claude.sh).
        ". /etc/profile.d/agent-playground.sh && apl setup",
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
  await step("check the token reaches the agent computer and nothing else", async () => {
    await putFile(rt, PINNED_FILE, JSON.stringify(agent) + "\n");
    const code = (path: string) => `$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer stub' https://api.runta.com${path})`;
    // Rule changes take a few seconds to apply (FRICTION #3).
    await waitUntil(rt, `test "${code(`/v2/runtimes/${agent.id}`)}" = 200 && test "${code("/v2/runtimes")}" = 401`, 30);
  });
  const github = await step("connect the GitHub repo for the PR", async (): Promise<PlaygroundSetup["github"]> => {
    const repo = githubRepoOf(repoDir);
    if (!repo) return { none: "the repo has no GitHub remote: the rounds run, but there is no PR at the end" };
    if (withoutPr) return { none: "the user chose to go without a pull request: the fixes stay on the playground's branch on the playground computer" };
    const runtaRepo = await runtaGithubRepo(acct, repo);
    if (!runtaRepo)
      return {
        needs_connecting: `${repo.owner}/${repo.name} isn't connected to Runta: the user opens the link in their own browser, picks this repo, then setup_playground_computer runs again`,
        link: await githubConnectLink(acct, repo),
      };
    await bindGithubRepo(acct, rt.id, runtaRepo);
    const laptopBranch = execFileSync("git", ["branch", "--show-current"], { cwd: repoDir, encoding: "utf8" }).trim() || undefined;
    const pinned: PlaygroundGithub = { owner: runtaRepo.owner, name: runtaRepo.name, base_branch: baseBranch(laptopBranch, await githubBranches(acct, runtaRepo), runtaRepo.default_branch) };
    await putFile(rt, GITHUB_FILE, JSON.stringify(pinned) + "\n");
    const url = `https://github.com/${pinned.owner}/${pinned.name}.git`;
    await mustSh(rt, `git -C ${repoPath} remote set-url origin ${url} 2>/dev/null || git -C ${repoPath} remote add origin ${url}`);
    return { repo: `${pinned.owner}/${pinned.name}`, base_branch: pinned.base_branch };
  });
  const progressPage = await step("start the progress page", async () => {
    // The token is made once, so the link stays the same across setups.
    const saved = await sh(rt, `cat ${PROGRESS_FILE}`);
    const token = saved.code === 0 ? (JSON.parse(saved.out) as { token: string }).token : newProgressToken();
    const url = progressUrl(rt.id, token);
    if (saved.code !== 0) await putFile(rt, PROGRESS_FILE, JSON.stringify({ playground: pg.name, url, token }) + "\n", "600");
    await startUnit(rt, "apl-progress", `node ${TOOLS_DIR}/dist/apl.mjs progress-page --repo ${repoPath} --playground ${pg.name}`, { env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/root" } });
    await waitUntil(rt, `curl -sf -o /dev/null 'http://127.0.0.1:${PROGRESS_PORT}/api/state?t=${token}'`, 30, "apl-progress");
    return url;
  });
  const carried = await step("carry this conversation over, ready Claude Code in tmux", async () => {
    // Only the first time: later, the copy there is the one that grows; never overwrite it.
    const conversation = currentConversation(repoDir);
    const remoteDir = `/root/.claude/projects/${projectsDirName(repoPath)}`;
    const first = (await sh(rt, `test -e ${CLAUDE_LAUNCH}`)).code !== 0;
    if (!first) return undefined;
    if (conversation) {
      await mustSh(rt, `mkdir -p ${remoteDir}`);
      await rt.files.upload(conversation.file, `${remoteDir}/${conversation.id}.jsonl`);
    }
    await putFile(rt, "/root/.tmux.conf", tmuxConf(pg.name));
    await putFile(rt, CLAUDE_LAUNCH, claudeLaunchScript({ playground: pg.name, repoPath, conversationId: conversation?.id }), "755");
    return conversation?.id;
  });
  return {
    playground: pg.name,
    playground_computer: name,
    runtime_id: rt.id,
    repo_path: repoPath,
    branch,
    repo_copied: repoCopied,
    progress_page: progressPage,
    github,
    ...(carried && { conversation_carried: carried }),
    steps,
    next:
      "needs_connecting" in github
        ? `GitHub isn't connected for this repo yet, so there would be no PR at the end. Give the user this link to open in their own browser (a passkey won't work in an embedded browser), pick only this repo, and say when it's done; then run setup_playground_computer again: ${github.link}`
        : `Tell the user, and stop there: run \`apl connect ${pg.name}\` in your terminal. Claude Code opens on the playground computer and carries this conversation on (type /login there the first time). Give them the progress page link too.`,
  };
}
