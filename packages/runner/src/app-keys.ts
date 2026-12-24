// The keys Open Mic has of the user's, for the desktop app's Keys view, as JSON (apps/desktop): what each is for, where
// it is kept and which sessions on Runta use it. Never a value: Runta doesn't give one back.
//   open-mic secrets --json                     lists them
//   open-mic secrets --json --remove <id,id>    removes exactly those
import { existsSync, rmSync } from "node:fs";
import { parseArgs } from "node:util";
import { hostOf, keySecretName, SANDBOX_KEY } from "@open-mic/core";
import { account, credentialsPath, GITHUB_BASIC_SECRET, GITHUB_TOKEN_SECRET, loadRuntaToken, parseComputerName, readAgentConfig, RUNTA_TOKEN_SECRET, type Account } from "@open-mic/runta";
import { knownFolders } from "./app-agents.ts";
import { forgetKeyForms } from "./app-studio.ts";
import { keyPageOf, providerName, providerNamed, providerPage } from "./endpoint-check.ts";
import { RUNTA_DASHBOARD } from "./onboarding.ts";
import { registeredKey, sshKeyFile } from "./ssh-access.ts";

export interface KeptKey {
  /** "runta", "github", "ssh", or "key:<endpoint name>". */
  id: string;
  name: string;
  /** What it is for: "Your agent's model". */
  what: string;
  here: boolean;
  runta: boolean;
  /** Sessions with computers on Runta that use it: they can't continue without it. */
  used_by: string[];
  /** Where the user cancels the key itself: removing it here doesn't. */
  page?: string;
  /** Set when it can't be removed from here: it comes from RUNTA_TOKEN in the user's own shell. */
  from_shell?: boolean;
}
export interface KeptKeys {
  keys: KeptKey[];
  /** Why the ones in the Runta account couldn't be listed. */
  problem?: string;
}

export interface Secret {
  id: string;
  displayName: string;
}
interface Provider {
  name: string;
  page?: string;
}

const STILL_THERE = ["running", "suspended", "paused", "creating", "shutdown"];
const OURS = keySecretName("");

/** What the known agents call their providers, by stored key name: a key named "llm" is then "DeepSeek". */
function providersOf(folders: string[]): Map<string, Provider> {
  const named = new Map<string, Provider>();
  for (const folder of folders) {
    try {
      const config = readAgentConfig(folder);
      for (const e of config.llm) named.set(e.name, { name: providerName(hostOf(e)), page: keyPageOf(e) });
      if (config.sandbox.mode === "external") named.set(SANDBOX_KEY, { name: providerName(config.sandbox.host), page: providerPage(config.sandbox.host) });
    } catch {
      // not set up for tests yet
    }
  }
  return named;
}

/** The keys in the Runta account that Open Mic put there, one row each (GitHub's two forms of one login are one row). */
export function keysOnRunta(secrets: Secret[], uses: Map<string, string[]>, providers: Map<string, Provider>): KeptKey[] {
  const ours = secrets.filter((s) => s.displayName.startsWith(OURS));
  const usedBy = (...names: string[]) => [...new Set(ours.filter((s) => names.includes(s.displayName)).flatMap((s) => uses.get(s.id) ?? []))];
  const apart = new Set([RUNTA_TOKEN_SECRET, GITHUB_TOKEN_SECRET, GITHUB_BASIC_SECRET]);
  const keys: KeptKey[] = ours
    .filter((s) => !apart.has(s.displayName))
    .map((s) => {
      const name = s.displayName.slice(OURS.length);
      const p = providers.get(name) ?? providerNamed(name) ?? { name: name === SANDBOX_KEY ? "Code provider" : name };
      return {
        id: `key:${name}`,
        ...p,
        what: name === SANDBOX_KEY ? "Runs your agent's code" : "Your agent's model",
        here: false,
        runta: true,

        used_by: usedBy(s.displayName),
      };
    });
  const github = ours.find((s) => s.displayName === GITHUB_TOKEN_SECRET) ?? ours.find((s) => s.displayName === GITHUB_BASIC_SECRET);
  if (github)
    keys.push({
      id: "github",
      name: "GitHub",
      what: "Opens your pull request",
      here: false,
      runta: true,
      used_by: usedBy(GITHUB_TOKEN_SECRET, GITHUB_BASIC_SECRET),
    });
  return keys;
}

/** Which sessions' computers on Runta use each secret, by secret id. */
async function secretUses(acct: Account): Promise<Map<string, string[]>> {
  const uses = new Map<string, string[]>();
  const computers = (await acct.runta.runtimes.list(STILL_THERE)).flatMap((rt) => {
    const parts = parseComputerName(rt.name);
    return parts ? [{ id: rt.id, session: parts.playground }] : [];
  });
  await Promise.all(
    computers.map(async (c) => {
      const { data } = await acct.rest.api<{ data: { secret_configuration?: Array<{ secret_id: string }> } }>("GET", `/v2/runtimes/${c.id}`);
      for (const { secret_id } of data.secret_configuration ?? []) uses.set(secret_id, [...new Set([...(uses.get(secret_id) ?? []), c.session])]);
    }),
  );
  return uses;
}

export async function keptKeys(): Promise<KeptKeys> {
  const ssh: KeptKey[] = existsSync(sshKeyFile()) ? [{ id: "ssh", name: "SSH key", what: "Connects this Mac to Runta", here: true, runta: true, used_by: [] }] : [];
  try {
    loadRuntaToken();
  } catch {
    return { keys: ssh }; // signed out
  }
  const from_shell = Boolean(process.env.RUNTA_TOKEN);
  const runta: KeptKey = {
    id: "runta",
    name: "Runta",
    what: "Runs your tests",
    here: true,
    runta: false,

    used_by: [],
    page: RUNTA_DASHBOARD,
    ...(from_shell && { from_shell }),
  };
  try {
    const acct = account();
    const [secrets, uses] = await Promise.all([acct.runta.secrets.list(), secretUses(acct)]);
    const copy = secrets.find((s) => s.displayName === RUNTA_TOKEN_SECRET);
    return { keys: [{ ...runta, runta: Boolean(copy), used_by: (copy && uses.get(copy.id)) ?? [] }, ...keysOnRunta(secrets, uses, providersOf(knownFolders())), ...ssh] };
  } catch (err) {
    return { keys: [runta, ...ssh], problem: `Couldn't list the keys in your Runta account (${(err as Error).message}).` };
  }
}

/** The order to remove in: Runta's own last, since the others are reached with it. */
export const removalOrder = (ids: string[]) => [...ids].sort((a, b) => Number(a === "runta") - Number(b === "runta"));

const signedIn = (): Account | undefined => {
  try {
    return account();
  } catch {
    return undefined;
  }
};

async function removeKey(id: string) {
  if (id === "ssh") {
    const rest = signedIn()?.rest; // signed out: only this Mac's copy can go
    const known = rest && (await registeredKey(rest));
    if (known) await rest.api("DELETE", `/v2/ssh-keys/${known.id}`);
    rmSync(sshKeyFile(), { force: true });
    rmSync(`${sshKeyFile()}.pub`, { force: true });
    return;
  }
  const names = id === "runta" ? [RUNTA_TOKEN_SECRET] : id === "github" ? [GITHUB_TOKEN_SECRET, GITHUB_BASIC_SECRET] : id.startsWith("key:") ? [keySecretName(id.slice(4))] : undefined;
  if (!names) throw new Error(`no key "${id}"`);
  const { runta } = account();
  try {
    for (const s of await runta.secrets.list()) if (names.includes(s.displayName)) await runta.secrets.delete(s.id);
  } catch (err) {
    // A token Runta no longer takes must still be removable from this Mac; Runta out of reach is only a reason to try later.
    if (id !== "runta" || !/401|403|unauthori[sz]ed|forbidden|invalid/i.test((err as Error).message)) throw err;
  }
  if (id === "runta") rmSync(credentialsPath(), { force: true });
}

/** Removes exactly these keys, and says why any stayed. Runta's own stays while another couldn't be removed. */
export async function removeKeys(ids: string[]): Promise<{ removed: string[]; failed: Record<string, string> }> {
  const removed: string[] = [];
  const failed: Record<string, string> = {};
  for (const id of removalOrder(ids)) {
    if (id === "runta" && Object.keys(failed).length) {
      failed.runta = "Kept, so you can still reach the ones that weren't removed.";
      continue;
    }
    try {
      await removeKey(id);
      removed.push(id);
    } catch (err) {
      failed[id] = (err as Error).message;
    }
  }
  return { removed, failed };
}

export async function secretsJson() {
  const v = parseArgs({ args: process.argv.slice(3), options: { json: { type: "boolean" }, remove: { type: "string" } } }).values;
  if (!v.remove) return console.log(JSON.stringify(await keptKeys()));
  const did = await removeKeys(v.remove.split(","));
  for (const folder of knownFolders()) forgetKeyForms(folder);
  console.log(JSON.stringify(did));
}
