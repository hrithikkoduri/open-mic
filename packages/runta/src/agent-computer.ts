// setup_agent_computer (SPEC §3.1, §5.1): create or reuse the agent computer, put the agent on it,
// start the harness and fake service, then lock the network. Safe to run twice.
import type { AgentConfig, LlmEndpoint } from "@open-mic/core";
import { agentEnv } from "@open-mic/harness";
import { countingProxyCommand, TRUST_ENV } from "./counting-proxy.ts";
import { networkPlan, tokenSavingPolicy, type SecretRule } from "./network.ts";
import { repoArchive } from "./repo-archive.ts";
import { saveCheckpoint, type Restorable } from "./checkpoint-reset.ts";
import { mustSh, sh, startUnit, waitUntil, type RuntimeLike } from "./shell.ts";

/** Runta suspends a computer after this long with no calls from outside; open-mic keep-awake calls in while work runs. */
export const IDLE_SUSPEND_SECS = 20 * 60;

export const REPO_DIR = "/work/repo";
export const HARNESS_PATH = "/opt/open-mic/open-mic-harness.mjs";
export const HARNESS_SOCKET = "/run/open-mic/harness.sock";
const NODE_VERSION = "v22.12.0";

export interface AgentComputerDeps {
  /** Finds the agent computer by name or creates it with the SPEC §3.1 settings. */
  findOrCreate(name: string): Promise<RuntimeLike>;
  /** PATCH /v2/runtimes/{id}; secret rules aren't in the SDK. */
  patchRuntime(id: string, body: { secret_configuration?: SecretRule[]; llm_token_saving_policy?: ReturnType<typeof tokenSavingPolicy> }): Promise<unknown>;
  /** Secret ids by LLM endpoint name ("openrouter" → id), from the user's Runta secrets. */
  secretIds: Record<string, string>;
  log?: (step: string, detail?: string) => void;
}

export interface SetupOptions {
  name: string;
  repoDir: string;
  /** The playground this computer serves: the harness reads its plan for the fake service. */
  playground: string;
  config: AgentConfig;
  /** Every LLM endpoint the agent computer may reach, with its key swapped in (endpointsFor). */
  endpoints: LlmEndpoint[];
  /** The bundled open-mic-harness (npm run build:harness). */
  harnessBundle: string;
}

/** A setup step failed: which one, what it printed, and which steps had already finished. */
export class SetupFailure extends Error {
  constructor(
    readonly failed_step: string,
    readonly error: string,
    readonly completed_steps: SetupResult["steps"],
  ) {
    super(`setup failed at "${failed_step}": ${error}`);
  }
}

export interface SetupResult {
  runtime_id: string;
  steps: Array<{ step: string; seconds: number }>;
}

/**
 * Node isn't on Runta's clean image, and neither is xz (checked 2026-12-07), so take the .tar.gz build.
 * Installed before the network is locked.
 */
export const installNodeCommand = `set -e
node -v >/dev/null 2>&1 && exit 0
arch=$(uname -m); case "$arch" in x86_64) a=x64;; aarch64) a=arm64;; *) echo "unsupported arch $arch" >&2; exit 1;; esac
curl -fsSL -o /tmp/node.tgz https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-$a.tar.gz
tar -xzf /tmp/node.tgz -C /opt && rm /tmp/node.tgz
ln -sf /opt/node-${NODE_VERSION}-linux-$a/bin/node /usr/local/bin/node
node -v`;

/** Docker from the distribution's packages, started under systemd (or by hand where systemd doesn't run it). */
export const installDockerCommand = `command -v docker >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io >/dev/null; }
systemctl enable --now docker >/dev/null 2>&1 || (pgrep dockerd >/dev/null || (nohup dockerd >/var/log/dockerd.log 2>&1 &))
for i in $(seq 30); do docker info >/dev/null 2>&1 && exit 0; sleep 1; done
echo "Docker installed but its daemon didn't start:" >&2; tail -20 /var/log/dockerd.log >&2 2>/dev/null; exit 1`;

export async function setupAgentComputer(deps: AgentComputerDeps, { name, repoDir, playground, config, endpoints, harnessBundle }: SetupOptions): Promise<SetupResult> {
  const steps: SetupResult["steps"] = [];
  const step = async <T>(label: string, run: () => Promise<T>): Promise<T> => {
    const start = Date.now();
    deps.log?.(label);
    let result: T;
    try {
      result = await run();
    } catch (err) {
      throw new SetupFailure(label, (err as Error).message, steps);
    }
    steps.push({ step: label, seconds: Math.round((Date.now() - start) / 100) / 10 });
    return result;
  };
  const network = networkPlan(endpoints, deps.secretIds, config.sandbox); // fails early if a key is missing

  const rt = await step("find or create the agent computer", () => deps.findOrCreate(name));
  // Open the network while setting up (setup commands need package registries); it is locked at the end.
  await step("open the network for setup", async () => {
    await deps.patchRuntime(rt.id, { secret_configuration: [], llm_token_saving_policy: tokenSavingPolicy(false) });
    await rt.egress.setPolicy({ mode: "denylist", allowedHosts: [], deniedHosts: [] });
    await rt.updateIdleSuspendAfterSecs(IDLE_SUSPEND_SECS); // the playground computer's keep-awake calls in while work runs
  });
  await step("install Node", () => mustSh(rt, installNodeCommand, 300, "installing Node"));
  await step("upload the harness", async () => {
    await mustSh(rt, `mkdir -p ${HARNESS_PATH.replace(/\/[^/]+$/, "")}`);
    await rt.files.upload(harnessBundle, HARNESS_PATH);
  });
  await step("upload the agent's repo", async () => {
    const archive = repoArchive(repoDir);
    await rt.files.upload(archive.path, "/tmp/open-mic-repo.tgz");
    await mustSh(rt, `rm -rf ${REPO_DIR} && mkdir -p ${REPO_DIR} && tar -xzf /tmp/open-mic-repo.tgz -C ${REPO_DIR} && rm /tmp/open-mic-repo.tgz`, 300, "unpacking the repo");
  });
  const env = agentEnv(config, "setup", { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/root", ...TRUST_ENV });
  // sandbox: local with Docker: installed while the network is still open, so setup commands can pull images.
  if (config.sandbox.mode === "local" && config.sandbox.docker) await step("install Docker for the agent's sandbox", () => mustSh(rt, installDockerCommand, 600, "installing Docker"));
  for (const command of config.setup) {
    await step(`setup: ${command}`, () => mustSh(rt, `cd ${REPO_DIR} && ${command}`, 900, `setup command "${command}"`));
  }
  // Before any agent process starts, so every LLM call it makes goes through the counting proxy (SPEC §5.5).
  await step("start the token-counting proxy", () => mustSh(rt, countingProxyCommand(network.allowedHosts, HARNESS_PATH), 120, "starting the counting proxy"));
  for (const proc of config.start) {
    await step(`start: ${proc.name}`, async () => {
      await startUnit(rt, `open-mic-start-${proc.name}`, proc.run, { cwd: REPO_DIR, env });
      if (proc.ready) await waitUntil(rt, `cd ${REPO_DIR} && ${proc.ready}`, 120, `open-mic-start-${proc.name}`);
    });
  }
  await step("start the harness and fake service", async () => {
    await startUnit(rt, "open-mic-harness", `node ${HARNESS_PATH} serve --repo ${REPO_DIR} --playground ${playground} --socket ${HARNESS_SOCKET}`, { env: { PATH: env.PATH, HOME: "/root", ...TRUST_ENV } });
    await waitUntil(rt, `node ${HARNESS_PATH} health --socket ${HARNESS_SOCKET}`, 60, "open-mic-harness");
  });
  await step("lock the network", async () => {
    await deps.patchRuntime(rt.id, { secret_configuration: network.secretRules });
    await rt.egress.setPolicy({ mode: "allowlist", allowedHosts: network.allowedHosts, deniedHosts: [] });
    // Rule changes take a few seconds to apply, with no signal: wait until a blocked host is blocked.
    await waitUntil(rt, `test "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 https://github.com)" = "000"`, 30);
  });
  if (config.reset.mode === "checkpoint") await step("save a checkpoint to reset from before each conversation", () => saveCheckpoint(rt as Restorable, network));
  return { runtime_id: rt.id, steps };
}

/** Is the network locked as planned? Used by setup_agent_computer's report and the M3 proof. */
export async function checkLocked(rt: RuntimeLike, allowedHost: string) {
  const code = async (url: string) => (await sh(rt, `curl -s -o /dev/null -w '%{http_code}' --max-time 10 ${url}`, 30)).out.trim();
  return { blocked: await code("https://github.com"), allowed: await code(`https://${allowedHost}`) };
}
