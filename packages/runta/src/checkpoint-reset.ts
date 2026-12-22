// reset: { mode: checkpoint } (BACKLOG 6). After setup, the agent computer is saved once as a Runta checkpoint. Before
// each conversation it is restored, which on Runta makes a new computer (Runtime.restore creates one from the
// checkpoint; tested 16 s, running processes survive). A restore doesn't keep the network lock or the key rules
// (FRICTION "a restore drops the network lock"), so both are put back, and checked, before a conversation uses it.
// The fake service's recorded replies are carried over: they grow during a round and the checkpoint predates them.
//
// Making a computer needs POST /v2/runtimes, which the playground computer's usual token (its own agent computer's paths
// only) can't do: in this mode setup gives it every computer's and checkpoint's paths (playground-computer.ts).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { recordingsFile } from "@open-mic/core";
import { IDLE_SUSPEND_SECS, REPO_DIR } from "./agent-computer.ts";
import type { NetworkPlan } from "./network.ts";
import { PINNED_FILE, type PinnedAgentComputer } from "./playground.ts";
import { sh, waitUntil, type RuntimeLike } from "./shell.ts";

/** On the playground computer: the checkpoint to reset from, and the network lock to put back after each restore. */
export const CHECKPOINT_FILE = "/opt/open-mic/agent-checkpoint.json";

export interface SavedCheckpoint {
  checkpoint_id: string;
  network: NetworkPlan;
}

/** The parts of the SDK's Runtime a restore uses. */
export type Restorable = RuntimeLike & {
  name: string;
  checkpoints: { create(kind?: string, name?: string | null, options?: { timeoutMs?: number }): Promise<{ id: string }> };
  restore(checkpointId: string, options?: { name?: string | null; egressPolicy?: { mode: "allowlist"; allowedHosts: string[]; deniedHosts: string[] }; idleSuspendAfterSecs?: number | null; wait?: boolean }): Promise<RuntimeLike>;
};

type PatchRuntime = (id: string, body: object) => Promise<unknown>;

export function savedCheckpoint(file = CHECKPOINT_FILE): SavedCheckpoint | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as SavedCheckpoint) : undefined;
}

/**
 * How long to wait for a checkpoint to be ready. The SDK's own wait is four minutes; a real agent computer (4 GB, a
 * browser installed) took about thirteen (measured 2026-12-22), a small one under a minute.
 */
const SAVE_TIMEOUT_MS = 30 * 60_000;

/** Setup's last step in checkpoint mode: the locked, running agent computer, saved. */
export async function saveCheckpoint(rt: Restorable, network: NetworkPlan, file = CHECKPOINT_FILE): Promise<SavedCheckpoint> {
  const cp = await rt.checkpoints.create("full", `${rt.name}-ready`, { timeoutMs: SAVE_TIMEOUT_MS });
  const saved = { checkpoint_id: cp.id, network };
  writeFileSync(file, JSON.stringify(saved, null, 2) + "\n");
  return saved;
}

const lockOf = (n: NetworkPlan) => ({ mode: "allowlist" as const, allowedHosts: n.allowedHosts, deniedHosts: [] });
const recordingsPath = () => recordingsFile(REPO_DIR);

/** How long Runta may take to free a deleted computer's name before the restore under that name is given up. */
const NAME_FREE_MS = 120_000;

/**
 * A fresh agent computer from the checkpoint, locked as setup left it, with the recorded replies carried over; the
 * pinned id moves to the new one. The old computer is deleted first: Runta allows one computer a name (a restore
 * beside it is refused, 409 already_exists, seen 2026-12-22), and the name is how the laptop finds this computer.
 * The checkpoint outlives the computer it was made from. Returns the new computer.
 */
export async function restoreFresh(old: Restorable, saved: SavedCheckpoint, patchRuntime: PatchRuntime, pinnedFile = PINNED_FILE, nameFreeMs = NAME_FREE_MS): Promise<Restorable> {
  const recorded = await sh(old, `cat ${recordingsPath()} 2>/dev/null`, 30).catch(() => undefined);
  const name = old.name;
  await old.delete();
  let fresh: Restorable | undefined;
  for (const deadline = Date.now() + nameFreeMs; !fresh; ) {
    try {
      fresh = (await old.restore(saved.checkpoint_id, { name, egressPolicy: lockOf(saved.network), idleSuspendAfterSecs: IDLE_SUSPEND_SECS, wait: true })) as Restorable;
    } catch (err) {
      // Runta lists a deleted computer as "deleting" for a while, and its name stays taken until then.
      if ((err as { code?: string }).code !== "already_exists" || Date.now() > deadline) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await patchRuntime(fresh.id, { secret_configuration: saved.network.secretRules });
  await fresh.egress.setPolicy(lockOf(saved.network));
  // Rule changes take a few seconds to apply, with no signal: wait until a blocked host is blocked.
  await waitUntil(fresh, `test "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 https://github.com)" = "000"`, 30);
  if (recorded?.code === 0 && recorded.out.trim()) await fresh.files.write(recordingsPath(), recorded.out);
  if (existsSync(pinnedFile)) {
    const pinned = JSON.parse(readFileSync(pinnedFile, "utf8")) as PinnedAgentComputer;
    writeFileSync(pinnedFile, JSON.stringify({ ...pinned, id: fresh.id }, null, 2) + "\n");
  }
  return fresh;
}
