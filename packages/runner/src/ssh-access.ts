// Reaching a Runta computer over plain ssh, with nothing of Runta's installed on this machine (tested 2026-12-22:
// `ssh -p 443 <computer id>@ssh.runta.com` with a key registered over REST and attached to the computer). Open Mic has
// its own key (~/.config/open-mic/ssh_ed25519); the user's ~/.ssh keys and known_hosts are never used or changed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { configDir, type Account } from "@open-mic/runta";

export const SSH_HOST = "ssh.runta.com";
export const SSH_PORT = 443;
export const sshKeyFile = () => join(configDir(), "ssh_ed25519");
const knownHostsFile = () => join(configDir(), "ssh_known_hosts");

type Rest = Account["rest"];
interface KeyRecord {
  id: string;
  public_key: string;
}
/** The API answers a list as an array, or as an object holding one. */
const rows = <T>(data: unknown): T[] => (Array.isArray(data) ? data : ((Object.values(data as object).find(Array.isArray) as T[] | undefined) ?? []));
/** The key itself, without its type and comment. */
const keyBody = (file: string) => readFileSync(file, "utf8").trim().split(/\s+/)[1];

/** Open Mic's key in the user's Runta account, if it is registered there. */
export async function registeredKey(rest: Rest): Promise<KeyRecord | undefined> {
  if (!existsSync(`${sshKeyFile()}.pub`)) return undefined;
  const body = keyBody(`${sshKeyFile()}.pub`);
  const listed = await rest.api<{ data: unknown }>("GET", "/v2/ssh-keys");
  return rows<KeyRecord>(listed.data).find((k) => k.public_key.includes(body));
}

/** Makes Open Mic's key the first time and registers it with the account. `made` and `registered` say what was new. */
export async function ensureKey(rest: Rest): Promise<{ key: string; record: KeyRecord; made: boolean; registered: boolean }> {
  const key = sshKeyFile();
  const made = !existsSync(key);
  if (made) execFileSync("ssh-keygen", ["-t", "ed25519", "-N", "", "-C", "open-mic", "-f", key], { stdio: "ignore" });
  const have = await registeredKey(rest);
  if (have) return { key, record: have, made, registered: false };
  const created = await rest.api<{ data: KeyRecord }>("POST", "/v2/ssh-keys", { display_name: "open-mic", public_key: readFileSync(`${key}.pub`, "utf8").trim() });
  return { key, record: created.data, made, registered: true };
}

/**
 * Runta lets a key into a computer only once it is attached to that computer; registering it with the account isn't
 * enough (a computer made before the key was registered refused it: ssh asked for a password, 2026-12-09). True: it
 * was attached just now, and Runta needs a few seconds to apply it.
 */
export async function attachKey(rest: Rest, runtimeId: string, keyId: string): Promise<boolean> {
  const attached = await rest.api<{ data: unknown }>("GET", `/v2/runtimes/${runtimeId}/ssh-keys`);
  if (rows<{ id: string }>(attached.data).some((k) => k.id === keyId)) return false;
  let last: unknown;
  // Runta's gateway timed this call out once (504, 2026-12-22) and took it the next time.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { data: rt } = await rest.api<{ data: { revision: number } }>("GET", `/v2/runtimes/${runtimeId}`); // the API wants the current revision
      await rest.api("PUT", `/v2/runtimes/${runtimeId}/ssh-keys/${keyId}?expected_revision=${rt.revision}`);
      return true;
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw last;
}

/** Runta's own ssh host key, from its API, in a file of Open Mic's: ssh then refuses anything that isn't Runta. */
export async function pinHostKey(rest: Rest): Promise<string> {
  const { data } = await rest.api<{ data: { known_hosts: string } }>("GET", "/v2/ssh-host-key");
  writeFileSync(knownHostsFile(), `${data.known_hosts.trim()}\n`);
  return knownHostsFile();
}

/** ssh's arguments for running `remote` on a computer with a terminal, offering only Open Mic's key. */
export function sshArgs(runtimeId: string, key: string, knownHosts: string, remote: string): string[] {
  return [
    "-i",
    key,
    "-o",
    "IdentitiesOnly=yes",
    "-o",
    `UserKnownHostsFile=${knownHosts}`,
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ServerAliveInterval=30",
    "-p",
    String(SSH_PORT),
    "-t",
    `${runtimeId}@${SSH_HOST}`,
    remote,
  ];
}
