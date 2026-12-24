// The laptop side of the playground: what the MCP tools do with the user's Runta account.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import {
  activePlan,
  AgentConfig,
  endpointsNeedingKeys,
  keySecretName,
  playersOn,
  SANDBOX_KEY,
  sandboxKeyNames,
  Plan,
  planFile,
  pricesFile,
  priceTable,
  type LlmEndpoint,
  type PlaygroundRef,
  type PriceTable,
} from "@open-mic/core";
import { Runta } from "@runta/runta-sdk";
import { parse, parseDocument } from "yaml";
import { loadRuntaToken } from "./credentials.ts";

import { runtaRest } from "./rest.ts";
import { startProblem } from "./start-errors.ts";
import type { RuntimeLike } from "./shell.ts";
import { setupAgentComputer, type SetupResult } from "./agent-computer.ts";

export interface Account {
  runta: Runta;
  rest: ReturnType<typeof runtaRest>;
}

export function account(token = loadRuntaToken()): Account {
  return { runta: new Runta({ token }), rest: runtaRest({ token }) };
}

export function readAgentConfig(repoDir: string): AgentConfig {
  return AgentConfig.parse(parse(readFileSync(join(repoDir, "open-mic.yaml"), "utf8")));
}

/** The plan as it runs: without what the user switched off in the plan form. */
export function readPlan(pg: PlaygroundRef): Plan {
  return activePlan(readWholePlan(pg));
}

/** One change to the plan file: the value at a path ("tasks", 2, "skip"). */
export interface PlanEdit {
  path: Array<string | number>;
  value: unknown;
}

/** Changes the plan file in place (the plan form), keeping everything else as Claude Code wrote it, comments included. */
export function editPlan(pg: PlaygroundRef, edits: PlanEdit[]) {
  const doc = parseDocument(readFileSync(planFile(pg), "utf8"));
  for (const e of edits) doc.setIn(e.path, e.value);
  Plan.parse(doc.toJS()); // never write a plan that no longer reads
  writeFileSync(planFile(pg), doc.toString({ lineWidth: 0 })); // no re-wrapping: the file stays as Claude Code laid it out
}

/** The plan as written, switched-off tasks and simulated users included (the plan form shows them). */
export function readWholePlan(pg: PlaygroundRef): Plan {
  return Plan.parse(parse(readFileSync(planFile(pg), "utf8")));
}

/** Built-in prices plus the repo's own (.open-mic/prices.yaml, shared by its playgrounds). */
export function readPrices(repoDir: string): PriceTable {
  const file = pricesFile(repoDir);
  return priceTable(existsSync(file) ? (parse(readFileSync(file, "utf8")) as Record<string, unknown>) : {});
}

/**
 * What identifies a repo on any computer: its first commit (the same on the laptop and the playground computer),
 * or its folder path when it isn't a git repo.
 */
export function repoIdentity(repoDir: string): string {
  try {
    return execFileSync("git", ["rev-list", "--max-parents=0", "HEAD"], { cwd: repoDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .trim()
      .split("\n")[0];
  } catch {
    return resolve(repoDir);
  }
}

/** The repo's folder name as it appears in its computers' names. */
export const repoSlug = (repoDir: string) =>
  basename(resolve(repoDir))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30) || "agent";

/** Six hex characters that tell this repo apart from another with the same folder name. */
export const repoHash = (repoDir: string) => createHash("sha256").update(repoIdentity(repoDir)).digest("hex").slice(0, 6);

/**
 * A Runta computer name for a playground and role, found again by name, so no local state is needed:
 * open-mic-<role>-<repo folder>-<repo hash>--<playground>. Slugs never hold "--", so the name splits back unambiguously.
 */
export function computerName(role: "agent" | "playground", pg: PlaygroundRef) {
  return `open-mic-${role}-${repoSlug(pg.repo)}-${repoHash(pg.repo)}--${pg.name}`;
}

export interface ComputerNameParts {
  role: "agent" | "playground";
  repo_slug: string;
  repo_hash: string;
  playground: string;
}

/** computerName's parts back from a Runta computer name, or undefined for any other computer. */
export function parseComputerName(name: string): ComputerNameParts | undefined {
  const m = /^open-mic-(agent|playground)-([a-z0-9-]+)-([0-9a-f]{6})--([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(name);
  return m ? { role: m[1] as ComputerNameParts["role"], repo_slug: m[2], repo_hash: m[3], playground: m[4] } : undefined;
}

/** One agent computer per playground. */
export const agentComputerName = (pg: PlaygroundRef) => computerName("agent", pg);

/** States worth reusing. Right after a delete, Runta still lists the computer as "deleting" for a while. */
const USABLE = ["running", "suspended", "paused", "creating"];

/**
 * On the playground computer, the Runta token only works for its own agent computer's paths (SPEC §7), so it can't
 * list computers or secrets. Setup writes what it would have looked up here instead.
 */
/**
 * An empty agent computer for the playground (SPEC §3.1 sizes). The laptop creates it, with the user's full Runta key,
 * just before the playground computer; the playground computer then sets it up with a key that reaches only it.
 */
export async function createAgentComputer(acct: Account, pg: PlaygroundRef): Promise<RuntimeLike> {
  const found = (await findAgentComputer(acct, pg)) ?? (await findShutDown(acct, agentComputerName(pg)));
  return found ?? ((await acct.runta.runtimes.create(agentComputerName(pg), { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 })) as unknown as RuntimeLike);
}

/**
 * A computer Runta shut down is still the playground's (2026-12-11: the account ran out of credit and Runta shut both of
 * Dexter's computers down in the same second). It boots again with its disk, public port and network setting kept; what
 * systemd-run started is gone. Booting it, rather than making a new one, keeps two computers from sharing a name.
 */
export async function bootIfShutDown({ rest }: Account, rt: { id: string; cachedInfo: { status: string }; boot(): Promise<void> }) {
  if (String(rt.cachedInfo.status) !== "shutdown") return;
  try {
    await rt.boot();
  } catch (err) {
    // The SDK only says "entered error state"; Runta's own reason (balance_exhausted, …) is on the computer.
    const message = (err as Error).message;
    const info = await rest.api<{ data: { error_code?: string } }>("GET", `/v2/runtimes/${rt.id}`).catch(() => undefined);
    const why = startProblem(info?.data.error_code, message);
    throw new Error(why ? `Runta couldn't start it: ${why}.` : `Runta couldn't start it: ${message}`);
  }
}

async function findShutDown(acct: Account, name: string): Promise<RuntimeLike | undefined> {
  const rt = (await acct.runta.runtimes.list(["shutdown"])).find((r) => r.name === name);
  if (!rt) return undefined;
  await bootIfShutDown(acct, rt);
  return rt as unknown as RuntimeLike;
}

export const PINNED_FILE = "/opt/open-mic/agent-computer.json";

export interface PinnedAgentComputer {
  name: string;
  id: string;
  /** Runta secret ids of the LLM keys, by provider. */
  secret_ids: Record<string, string>;
}

export function pinnedAgentComputer(file = PINNED_FILE): PinnedAgentComputer | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as PinnedAgentComputer) : undefined;
}

export async function findAgentComputer({ runta }: Account, pg: PlaygroundRef): Promise<RuntimeLike | undefined> {
  const name = agentComputerName(pg);
  const pinned = pinnedAgentComputer();
  if (pinned?.name === name) {
    try {
      return (await runta.runtimes.get(pinned.id)) as unknown as RuntimeLike;
    } catch {
      return undefined; // deleted: setup_agent_computer from the laptop makes a new one
    }
  }
  return (await runta.runtimes.list(USABLE)).find((r) => r.name === name) as unknown as RuntimeLike | undefined;
}

/**
 * The agent computer, started again first if Runta shut it down or it was suspended (the idle watchdog suspends it after a
 * quiet spell): what a round, a pair or setup needs. Undefined when there is none.
 */
export async function agentComputerReady(acct: Account, pg: PlaygroundRef): Promise<RuntimeLike | undefined> {
  const rt = await findAgentComputer(acct, pg);
  if (!rt) return undefined;
  const live = rt as unknown as { id: string; cachedInfo: { status: string }; boot(): Promise<void>; resume(): Promise<void> };
  const state = String(live.cachedInfo?.status ?? "running");
  if (state === "shutdown") await bootIfShutDown(acct, live);
  else if (state === "suspended" || state === "paused") await live.resume();
  return rt;
}

/** Which endpoint keys are stored in Runta (`open-mic keys`), by endpoint name: secret id or missing. */
export async function keyStatus({ runta }: Account, names: string[]): Promise<Record<string, string | undefined>> {
  const pinned = pinnedAgentComputer();
  if (pinned) return Object.fromEntries(names.map((n) => [n, pinned.secret_ids[n]]));
  const secrets = await runta.secrets.list();
  return Object.fromEntries(names.map((n) => [n, secrets.find((s) => s.displayName === keySecretName(n))?.id]));
}

/** The LLM endpoints a playground needs keys for: the agent's, plus OpenAI when the plan names models for the testing side and the agent has none they can use. */
export function endpointsFor(config: AgentConfig, pg?: PlaygroundRef): LlmEndpoint[] {
  if (pg) {
    try {
      const plan = readPlan(pg);
      return endpointsNeedingKeys(config, playersOn(plan), plan.llm);
    } catch {
      // no plan yet: the user's coding agent plays the testing side
    }
  }
  return endpointsNeedingKeys(config, "coding_agent");
}

/**
 * The keys the user still has to give, by name: the LLM endpoints' and an outside code provider's (E2B). Runta's own token
 * is not one of them: setup stores it.
 */
export async function missingKeys(acct: Account, config: AgentConfig, pg?: PlaygroundRef): Promise<string[]> {
  const names = [...endpointsFor(config, pg).map((e) => e.name), ...(config.sandbox.mode === "external" ? [SANDBOX_KEY] : [])];
  const stored = await keyStatus(acct, names);
  return names.filter((n) => !stored[n]);
}

const storedIds = (keys: Record<string, string | undefined>) => Object.fromEntries(Object.entries(keys).filter((e): e is [string, string] => Boolean(e[1])));

export async function setupForPlayground(acct: Account, pg: PlaygroundRef, harnessBundle: string, log?: (step: string) => void): Promise<SetupResult> {
  const config = readAgentConfig(pg.repo);
  const endpoints = endpointsFor(config, pg);
  const secretIds = storedIds(await keyStatus(acct, [...endpoints.map((e) => e.name), ...sandboxKeyNames(config.sandbox)]));
  const name = agentComputerName(pg);
  return setupAgentComputer(
    {
      findOrCreate: async () => {
        const found = await agentComputerReady(acct, pg);
        if (found) return found;
        if (pinnedAgentComputer()) throw new Error(`the agent computer ${name} is gone; the playground computer can't make one. Run setup_playground_computer from the laptop again`);
        return createAgentComputer(acct, pg);
      },
      patchRuntime: (id, body) => acct.rest.patchRuntime(id, body),
      secretIds,
      log,
    },
    { name, repoDir: pg.repo, playground: pg.name, config, endpoints, harnessBundle },
  );
}

/** Deletes the playground's agent computer. Returns its id, or undefined if there was none. */
export async function shutdownAgentComputer(acct: Account, pg: PlaygroundRef): Promise<string | undefined> {
  const rt = await findAgentComputer(acct, pg);
  if (!rt) return undefined;
  await rt.delete();
  return rt.id;
}
