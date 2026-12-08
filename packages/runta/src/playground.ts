// The laptop side of the playground: what the MCP tools do with the user's Runta account.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { AgentConfig, Plan, priceTable, type PriceTable } from "@agent-playground/core";
import { Runta } from "@runta/runta-sdk";
import { parse } from "yaml";
import { loadRuntaToken } from "./credentials.ts";
import { keySecretName } from "./network.ts";
import { runtaRest } from "./rest.ts";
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
  return AgentConfig.parse(parse(readFileSync(join(repoDir, "agent-playground.yaml"), "utf8")));
}

export function readPlan(repoDir: string): Plan {
  return Plan.parse(parse(readFileSync(join(repoDir, ".agent-playground", "plan.yaml"), "utf8")));
}

/** Built-in prices plus the repo's own (.agent-playground/prices.yaml). */
export function readPrices(repoDir: string): PriceTable {
  const file = join(repoDir, ".agent-playground", "prices.yaml");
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

const slugOf = (repoDir: string) =>
  basename(resolve(repoDir))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30) || "agent";

/** A Runta computer name for this repo and role, found again by name, so no local state is needed. */
export function computerName(role: "agent" | "playground", repoDir: string) {
  return `apl-${role}-${slugOf(repoDir)}-${createHash("sha256").update(repoIdentity(repoDir)).digest("hex").slice(0, 6)}`;
}

/** One agent computer per agent repo. */
export const agentComputerName = (repoDir: string) => computerName("agent", repoDir);

/** States worth reusing. Right after a delete, Runta still lists the computer as "deleting" for a while. */
const USABLE = ["running", "suspended", "paused", "creating"];

export async function findAgentComputer({ runta }: Account, repoDir: string): Promise<RuntimeLike | undefined> {
  const name = agentComputerName(repoDir);
  return (await runta.runtimes.list(USABLE)).find((r) => r.name === name) as unknown as RuntimeLike | undefined;
}

/** Which provider keys are stored in Runta (`apl key set`), by provider: secret id or missing. */
export async function keyStatus({ runta }: Account, providers: string[]): Promise<Record<string, string | undefined>> {
  const secrets = await runta.secrets.list();
  return Object.fromEntries(providers.map((p) => [p, secrets.find((s) => s.displayName === keySecretName(p))?.id]));
}

/** The providers whose keys a repo needs: its LLMs, plus OpenAI for the fake service (SPEC §5.3). */
export const providersFor = (config: AgentConfig) => [...new Set([...config.llm.map((l) => l.provider), "openai"])];

export async function setupForRepo(acct: Account, repoDir: string, harnessBundle: string, log?: (step: string) => void): Promise<SetupResult> {
  const config = readAgentConfig(repoDir);
  const keys = await keyStatus(acct, providersFor(config));
  const secretIds = Object.fromEntries(Object.entries(keys).filter((e): e is [string, string] => Boolean(e[1])));
  const name = agentComputerName(repoDir);
  return setupAgentComputer(
    {
      findOrCreate: async () => (await findAgentComputer(acct, repoDir)) ?? ((await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 })) as unknown as RuntimeLike),
      patchRuntime: (id, body) => acct.rest.patchRuntime(id, body),
      secretIds,
      log,
    },
    { name, repoDir, config, harnessBundle },
  );
}

/** Deletes the repo's agent computer. Returns its id, or undefined if there was none. */
export async function shutdownAgentComputer(acct: Account, repoDir: string): Promise<string | undefined> {
  const rt = await findAgentComputer(acct, repoDir);
  if (!rt) return undefined;
  await rt.delete();
  return rt.id;
}
