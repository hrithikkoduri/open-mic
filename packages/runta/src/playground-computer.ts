// setup_playground_computer (SPEC §3.1, §3.2 `own` host): the user's Claude Code moves here and drives rounds.
// Installs Node, Claude Code, our MCP (single-file bundles), open-mic and the skill; copies the agent's repo with its
// git history; and lets our tools reach the Runta API with the user's token swapped in at Runta's gateway, so the
// token never exists on this computer (tested 2026-12-08: "stub" → 401 without the rule, 200 with it). It also
// starts the progress page on the public port, carries the laptop conversation over, and readies tmux so
// `open-mic connect` opens (or reattaches to) Claude Code there.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { keepOutOfGit, playgroundBranch, sandboxKeyNames, type PlaygroundRef, wholeHistory } from "@open-mic/core";
import { IDLE_SUSPEND_SECS, installNodeCommand } from "./agent-computer.ts";
import { CLAUDE_LAUNCH, claudeLaunchScript, currentConversation, projectsDirName, tmuxConf } from "./carry-conversation.ts";
import { currentCodexSession, type Driver, driverName, installDriverCommand, signInWords } from "./drivers.ts";
import {
  baseBranch,
  gitStubCredentials,
  GITHUB_BASIC_SECRET,
  GITHUB_FILE,
  GITHUB_STUB,
  GITHUB_TOKEN_SECRET,
  githubBasic,
  githubRepoOf,
  githubSecretRules,
  laptopGithubBranches,
  laptopGithubToken,
  type PlaygroundGithub,
} from "./github.ts";
import { connectGithub, runtaReach } from "./github-app.ts";
import { readTarget, slugOfRepo } from "./github-target.ts";
import { loadRuntaToken } from "./credentials.ts";
import { agentComputerName, bootIfShutDown, computerName, createAgentComputer, endpointsFor, keyStatus, PINNED_FILE, readAgentConfig, type Account } from "./playground.ts";
import { newProgressToken, PROGRESS_FILE, PROGRESS_PORT, progressUrl } from "./progress-link.ts";
import { repoFiles } from "./repo-archive.ts";
import { mustSh, sh, startUnit, waitUntil, type RuntimeLike } from "./shell.ts";

export const TOOLS_DIR = "/opt/open-mic";
export const RUNTA_TOKEN_SECRET = "open-mic-runta";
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
  github: { repo: string; base_branch: string } | { none: string };
  /** The laptop conversation the driver resumes there, when one was found and copied this time. */
  conversation_carried?: string;
  /** Who drives the rounds there: Claude Code or Codex (the MCP client that ran this setup). */
  driver: Driver;
  steps: Array<{ step: string; seconds: number }>;
  next: string;
}

export const playgroundRepoPath = (repoDir: string) => `/work/${basename(resolve(repoDir))}`;

/**
 * The progress page on the public port; returns its link. The token is made once and kept in PROGRESS_FILE, so the link
 * stays the same across setups and after a shut-down computer boots again (wake.ts).
 */
export async function startProgressPage(rt: RuntimeLike, repoPath: string, playground: string): Promise<string> {
  const saved = await sh(rt, `cat ${PROGRESS_FILE}`);
  const token = saved.code === 0 ? (JSON.parse(saved.out) as { token: string }).token : newProgressToken();
  const url = progressUrl(rt.id, token);
  if (saved.code !== 0) await putFile(rt, PROGRESS_FILE, JSON.stringify({ playground, url, token }) + "\n", "600");
  await startUnit(rt, "open-mic-progress", `node ${TOOLS_DIR}/dist/open-mic.mjs progress-page --repo ${repoPath} --playground ${playground}`, {
    env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/root" },
  });
  await waitUntil(rt, `curl -sf -o /dev/null 'http://127.0.0.1:${PROGRESS_PORT}/api/state?t=${token}'`, 30, "open-mic-progress");
  return url;
}

/**
 * The Runta API paths the playground computer's stub token is swapped for the real one on. Usually only its own agent
 * computer's; with checkpoint reset, every computer's and checkpoint's, since each restore makes a new computer.
 */
export function runtaTokenPaths(wide: boolean, agentId: string): string[] {
  return wide ? ["/v2/runtimes*", "/v2/checkpoints*"] : [`/v2/runtimes/${agentId}*`];
}

/** The idle watchdog (runner/keep-awake.ts) as a systemd unit; like the progress page, started again after every wake. */
export async function startKeepAwake(rt: RuntimeLike, repoPath: string, playground: string) {
  await startUnit(rt, "open-mic-keep-awake", `bash -lc 'exec node ${TOOLS_DIR}/dist/open-mic.mjs keep-awake --repo ${repoPath} --playground ${playground}'`, {
    env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/root" },
  });
}

/** The laptop conversation, copied where the driver looks for it on the playground computer; its id, or undefined. */
async function carryConversation(rt: RuntimeLike, driver: Driver, repoDir: string, repoPath: string): Promise<string | undefined> {
  if (driver === "codex") {
    const session = currentCodexSession(repoDir);
    if (!session) return undefined;
    const remote = `/root/.codex/sessions/${session.relative}`;
    await mustSh(rt, `mkdir -p "$(dirname ${remote})"`);
    await rt.files.upload(session.file, remote);
    return session.id;
  }
  const conversation = currentConversation(repoDir);
  if (!conversation) return undefined;
  const remoteDir = `/root/.claude/projects/${projectsDirName(repoPath)}`;
  await mustSh(rt, `mkdir -p ${remoteDir}`);
  await rt.files.upload(conversation.file, `${remoteDir}/${conversation.id}.jsonl`);
  return conversation.id;
}

/** The repo with its git history: tracked files, new files git doesn't ignore, and .git. Never .env. */
function repoWithHistory(repoDir: string): string {
  wholeHistory(repoDir); // a repo the app just downloaded may still be getting its older commits
  const files = repoFiles(repoDir).filter((f) => !/(^|\/)\.env(\.|$)/.test(f) || f.endsWith(".env.example"));
  const path = join(mkdtempSync(join(tmpdir(), "open-mic-pg-")), "repo.tgz");
  execFileSync("tar", ["--no-xattrs", "-czf", path, "--null", "-T", "-"], { cwd: repoDir, input: [...files, ".git"].join("\0"), env: { ...process.env, COPYFILE_DISABLE: "1" } });
  return path;
}

/** macOS tar adds Apple file attributes that Linux tar warns about; leave them out. */
const tarEnv = { ...process.env, COPYFILE_DISABLE: "1" };

/** dist/{open-mic,open-mic-mcp,open-mic-harness}.mjs, package.json (open-mic reads its version there), skills/open-mic/ and the plugin files (open-mic setup installs them as a Claude Code plugin), at the same paths under TOOLS_DIR. */
function tools(distDir: string, skillsDir: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "open-mic-tools-")), "tools.tgz");
  const skillsRoot = join(skillsDir, "..", "..");
  execFileSync(
    "tar",
    [
      "--no-xattrs",
      "-czf",
      path,
      "-C",
      join(distDir, ".."),
      "dist/open-mic.mjs",
      "dist/open-mic-mcp.mjs",
      "dist/open-mic-harness.mjs",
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
export async function putFile(rt: RuntimeLike, remotePath: string, text: string, mode = "644") {
  const local = join(mkdtempSync(join(tmpdir(), "open-mic-put-")), "file");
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
  "give it the Runta token for its agent computer only, and your GitHub login for the PR": "Runta adds them on the way out, so neither key sits on that computer",
  "install Node": "the test harness and our tools run on it",
  "install Claude Code": "the same Claude Code, carrying this conversation on",
  "install tmux": "keeps Claude Code running when you disconnect",
  "install our MCP, open-mic and the skill": "the Open Mic tools Claude Code uses there",
  "copy the agent's repo with its git history": "fixes are made on a branch of your repo, ready for the pull request",
  "git identity and the playground's branch": "commits come from you, on open-mic/<playground>",
  "check the token reaches the agent computer and nothing else": "proves the limit holds before anything runs",
  "let git and gh use your GitHub login": "Claude Code opens the pull request as you, with plain git and gh",
  "start the progress page": "a private page where you can watch every test conversation",
  "carry this conversation over, ready Claude Code in tmux": "so Claude Code there knows everything you agreed here",
};

export async function setupPlaygroundComputer(
  acct: Account,
  pg: PlaygroundRef,
  { distDir, skillsDir, log, driver = "claude" }: { distDir: string; skillsDir: string; log?: (s: string) => void; driver?: Driver },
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
    const found = (await acct.runta.runtimes.list([...USABLE, "shutdown"])).find((r) => r.name === name);
    // Runta sets a computer's public ports only when it is created.
    if (found && !found.cachedInfo.ingressSpecs.some((i) => i.runtimePort === PROGRESS_PORT))
      throw new Error(`${name} was made without the progress page port ${PROGRESS_PORT}, and Runta can't add one later: delete it, then run setup_playground_computer again`);
    if (found) await bootIfShutDown(acct, found);
    return (found ??
      (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000, ingressSpecs: [{ protocol: "http", runtimePort: PROGRESS_PORT }] }))) as unknown as RuntimeLike;
  });
  await step("let Runta suspend it when quiet, network open", async () => {
    await rt.updateIdleSuspendAfterSecs(IDLE_SUSPEND_SECS); // open-mic keep-awake calls in while work runs
    await rt.egress.setPolicy({ mode: "denylist", allowedHosts: [], deniedHosts: [] });
  });
  // The playground Claude runs commands without asking (Everything mode), so the Runta token it gets is good only
  // for this playground's agent computer: Runta's gateway adds it to requests for that computer's paths and to
  // nothing else (tested 2026-12-08: 200 there; 401 for another computer, the computer list and secrets).
  const agent = await step("create your agent's computer", async () => {
    const found = await createAgentComputer(acct, pg); // empty: the playground computer installs the agent on it
    const config = readAgentConfig(repoDir);
    const keys = await keyStatus(acct, [...endpointsFor(config, pg).map((e) => e.name), ...sandboxKeyNames(config.sandbox)]);
    const secret_ids = Object.fromEntries(Object.entries(keys).filter((e): e is [string, string] => Boolean(e[1])));
    return { name: agentComputerName(pg), id: found.id, secret_ids };
  });
  // The pull request at the end goes from the user's own GitHub account (the laptop's gh login, kept in Runta).
  // Or from Runta's GitHub app, when the user connected it (github-target.ts): then their login isn't needed here.
  const target = readTarget(pg);
  const via = target?.via ?? "login";
  const repo = target?.repo ?? githubRepoOf(repoDir);
  const ghToken = repo && via === "login" ? laptopGithubToken() : undefined;
  // reset: checkpoint restores into a new computer before each conversation (checkpoint-reset.ts): making one needs the
  // account's computer and checkpoint paths, so only then does the token reach beyond this agent computer.
  const wide = readAgentConfig(repoDir).reset.mode === "checkpoint";
  await step(`give it the Runta token for ${wide ? "your computers (checkpoint reset)" : "its agent computer only"}${ghToken ? ", and your GitHub login for the PR" : ""}`, async () => {
    const secret = await acct.runta.secrets.set(RUNTA_TOKEN_SECRET, loadRuntaToken());
    if (readAgentConfig(repoDir).sandbox.mode === "runta") agent.secret_ids.runta = secret.id; // the agent's sandboxes use it too
    const github =
      repo && ghToken ? githubSecretRules(repo, (await acct.runta.secrets.set(GITHUB_TOKEN_SECRET, ghToken)).id, (await acct.runta.secrets.set(GITHUB_BASIC_SECRET, githubBasic(ghToken))).id) : [];
    await acct.rest.patchRuntime(rt.id, {
      secret_configuration: [
        {
          secret_id: secret.id,
          egress_rules: runtaTokenPaths(wide, agent.id).map((path_pattern) => ({
            host_pattern: "api.runta.com",
            path_pattern,
            action: "header" as const,
            name: "Authorization",
            value_template: "Bearer ${secret}",
          })),
        },
        ...github,
      ],
    });
  });
  await step("install Node", () => mustSh(rt, installNodeCommand, 300, "installing Node"));
  await step(`install ${driverName(driver)}`, () => mustSh(rt, installDriverCommand(driver), 600, `installing ${driverName(driver)}`));
  await step("install tmux", () =>
    mustSh(rt, "command -v tmux >/dev/null || apt-get install -y -qq tmux >/dev/null 2>&1 || (apt-get update -qq && apt-get install -y -qq tmux >/dev/null)", 300, "installing tmux"),
  );
  await step("install our MCP, open-mic and the skill", async () => {
    await rt.files.upload(tools(distDir, skillsDir), "/tmp/open-mic-tools.tgz");
    await mustSh(
      rt,
      [
        `mkdir -p ${TOOLS_DIR} && tar -xzf /tmp/open-mic-tools.tgz -C ${TOOLS_DIR} && rm /tmp/open-mic-tools.tgz`,
        `printf '#!/bin/sh\\nexec node ${TOOLS_DIR}/dist/open-mic.mjs "$@"\\n' > /usr/local/bin/open-mic && chmod +x /usr/local/bin/open-mic`,
        `printf 'export RUNTA_TOKEN=stub\\nexport OPEN_MIC_HARNESS_BUNDLE=${TOOLS_DIR}/dist/open-mic-harness.mjs\\nexport PATH=/root/.local/bin:$PATH\\n' > /etc/profile.d/open-mic.sh`,
        // The MCP gets RUNTA_TOKEN=stub from the profile above: Claude Code starts in a login shell (start-claude.sh).
        ". /etc/profile.d/open-mic.sh && open-mic setup",
      ].join(" && "),
      120,
      "installing our tools",
    );
  });
  const repoCopied = await step("copy the agent's repo with its git history", async () => {
    // Once Claude Code works here, this copy is the one that changes; never overwrite it.
    if ((await sh(rt, `test -d ${repoPath}/.git`)).code === 0) return false;
    // The copy's git takes the same rule along: Open Mic's files are never committed there either.
    keepOutOfGit(repoDir);
    await rt.files.upload(repoWithHistory(repoDir), "/tmp/open-mic-repo.tgz");
    // --no-same-owner: owned by root here, or git refuses the folder ("not in a git directory").
    await mustSh(rt, `mkdir -p ${repoPath} && tar --no-same-owner -xzf /tmp/open-mic-repo.tgz -C ${repoPath} && rm /tmp/open-mic-repo.tgz`, 300, "unpacking the repo");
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
        // A fresh copy starts the branch from what the laptop had committed. Later runs leave
        // whatever branch Claude Code is on alone.
        ...(repoCopied ? [`git -C ${repoPath} checkout -q -B ${branch}`] : [`(git -C ${repoPath} rev-parse -q --verify refs/heads/${branch} >/dev/null || git -C ${repoPath} branch ${branch})`]),
        `git -C ${repoPath} log --oneline -1`,
      ].join(" && "),
      120,
      "setting the git identity",
    );
  });
  await step(wide ? "check the token reaches your computers" : "check the token reaches the agent computer and nothing else", async () => {
    await putFile(rt, PINNED_FILE, JSON.stringify(agent) + "\n");
    const code = (path: string) => `$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer stub' https://api.runta.com${path})`;
    // Rule changes take a few seconds to apply.
    await waitUntil(rt, `test "${code(`/v2/runtimes/${agent.id}`)}" = 200 && test "${code("/v2/runtimes")}" = ${wide ? 200 : 401}`, 30);
  });
  const github = await step(via === "runta" ? "connect it to your GitHub repo" : "let git and gh use your GitHub login", async (): Promise<PlaygroundSetup["github"]> => {
    if (!repo) return { none: "the repo has no GitHub remote: the rounds run, but there is no PR at the end" };
    if (via === "none") return { none: "the user skipped GitHub: the fixes stay on the playground's branch, and the app's Open a pull request button opens it at the end" };
    const url = `https://github.com/${repo.owner}/${repo.name}.git`;
    const pin = async (base_branch: string) => {
      const pinned: PlaygroundGithub = { owner: repo.owner, name: repo.name, base_branch, via, ...(target?.fork_of && { fork_of: slugOfRepo(target.fork_of) }) };
      await putFile(rt, GITHUB_FILE, JSON.stringify(pinned) + "\n");
      await mustSh(rt, `git -C ${repoPath} remote set-url origin ${url} 2>/dev/null || git -C ${repoPath} remote add origin ${url}`);
      return { repo: slugOfRepo(repo), base_branch };
    };
    const laptopBranch = execFileSync("git", ["branch", "--show-current"], { cwd: repoDir, encoding: "utf8" }).trim() || undefined;
    if (via === "runta") {
      const reach = await runtaReach(acct, repo);
      if (reach.state !== "reached") return { none: `Runta can't reach ${slugOfRepo(repo)} on GitHub any more: the fixes stay on the playground's branch` };
      await connectGithub(acct, rt.id, reach.repo);
      await mustSh(rt, "rm -f /etc/profile.d/open-mic-gh.sh"); // a login from an earlier setup would be used instead
      return pin(baseBranch(laptopBranch, reach.branches, reach.repo.default_branch));
    }
    if (!ghToken) return { none: "gh isn't signed in on the laptop, so there is no PR at the end: the user runs `gh auth login` there, then setup_playground_computer again" };
    const onGithub = laptopGithubBranches(repoDir);
    // A fork has only the original's default branch.
    const pinned = await pin(target?.fork_of ? onGithub.default_branch : baseBranch(laptopBranch, onGithub.branches, onGithub.default_branch));
    await mustSh(rt, `${gitStubCredentials} && echo 'export GH_TOKEN=${GITHUB_STUB}' > /etc/profile.d/open-mic-gh.sh`);
    return pinned;
  });
  const progressPage = await step("start the progress page", () => startProgressPage(rt, repoPath, pg.name));
  await step("start the idle watchdog", () => startKeepAwake(rt, repoPath, pg.name));
  const carried = await step(`carry this conversation over, ready ${driverName(driver)} in tmux`, async () => {
    // Only the first time: later, the copy there is the one that grows; never overwrite it.
    const first = (await sh(rt, `test -e ${CLAUDE_LAUNCH}`)).code !== 0;
    if (!first) return undefined;
    const conversation = await carryConversation(rt, driver, repoDir, repoPath);
    await putFile(rt, "/root/.tmux.conf", tmuxConf(pg.name));
    await putFile(rt, CLAUDE_LAUNCH, claudeLaunchScript({ playground: pg.name, repoPath, conversationId: conversation, driver }), "755");
    return conversation;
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
    driver,
    steps,
    next: `Tell the user, and stop there: run \`open-mic connect ${pg.name}\` in your terminal. ${driverName(driver)} opens on the playground computer and carries this conversation on (${signInWords(driver)}). Give them the progress page link too.`,
  };
}
