// sandbox: { mode: runta } (BACKLOG 7). The agent makes its sandboxes with Runta's SDK; its RUNTA_TOKEN is a stub that
// Runta's gateway swaps for the user's. Our counting proxy sits in front of api.runta.com (like the LLM hosts), and here
// decides what may pass: making a computer, which always starts network-locked and named as a sandbox, and calls to
// the computers the agent made. Nothing else: not the list of the user's computers, not their checkpoints. Each made
// computer is recorded by id, and deleted by id after the conversation (sandboxesDone).
import { appendFileSync, existsSync, readFileSync } from "node:fs";

export const RUNTA_API_HOST = "api.runta.com";
/** One line per sandbox made or deleted. On the agent computer only. */
export const SANDBOXES_FILE = "/var/log/open-mic-sandboxes.jsonl";
/** Every sandbox's name starts with this, so the user can tell them apart in their Runta account. */
export const SANDBOX_PREFIX = "open-mic-sandbox-";

export type GateDecision = { kind: "create" } | { kind: "pass" } | { kind: "refuse"; why: string };

export function gate(method: string, url: string, made: Set<string>): GateDecision {
  const path = url.split("?")[0].replace(/\/+$/, "");
  if (path === "/v2/runtimes" && method === "POST") return { kind: "create" };
  const m = /^\/v2\/runtimes\/([^/]+)(\/.*)?$/.exec(path);
  if (m && made.has(m[1])) return { kind: "pass" };
  return { kind: "refuse", why: "Open Mic lets the agent make Runta sandboxes and use the ones it made, nothing else in the account" };
}

/** The create request as the agent sent it, made network-locked and named as a sandbox. */
export function lockCreate(body: string): string {
  const req = (body ? JSON.parse(body) : {}) as Record<string, unknown>;
  delete req.checkpoint_id; // no restoring the user's checkpoints
  req.egress_policy = { mode: "allowlist", allowed_hosts: [] };
  const name = typeof req.name === "string" && req.name ? req.name : "sandbox";
  req.name = name.startsWith(SANDBOX_PREFIX) ? name : `${SANDBOX_PREFIX}${name}`.slice(0, 63);
  return JSON.stringify(req);
}

export interface SandboxLine {
  id: string;
  name?: string;
  made_at?: string;
  deleted_at?: string;
}

export function readSandboxLines(file = SANDBOXES_FILE): SandboxLine[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as SandboxLine);
}

/** The sandboxes the agent made that aren't deleted yet. */
export function liveSandboxes(lines: SandboxLine[]): Map<string, SandboxLine> {
  const live = new Map<string, SandboxLine>();
  for (const l of lines) {
    if (l.deleted_at) live.delete(l.id);
    else if (l.made_at) live.set(l.id, l);
  }
  return live;
}

export const recordSandbox = (line: SandboxLine, file = SANDBOXES_FILE) => appendFileSync(file, JSON.stringify(line) + "\n");

/** The id in Runta's reply to a create, if it has one. */
export function madeId(reply: string): string | undefined {
  try {
    const r = JSON.parse(reply) as { data?: { id?: string }; id?: string };
    return r.data?.id ?? r.id;
  } catch {
    return undefined;
  }
}

export interface SandboxUse {
  id: string;
  name?: string;
  seconds: number;
  deleted: boolean;
}

/**
 * After a conversation: deletes every sandbox the agent made that is still there, by id, through the same proxy (the
 * stub token is swapped at the gateway). Returns each one with how long it lived.
 */
export async function sandboxesDone(sinceMs: number, del: (id: string) => Promise<boolean>, file = SANDBOXES_FILE, now = () => new Date()): Promise<SandboxUse[]> {
  const live = liveSandboxes(readSandboxLines(file));
  const used: SandboxUse[] = [];
  for (const s of live.values()) {
    const made = Date.parse(s.made_at ?? "");
    const deleted = await del(s.id).catch(() => false);
    const at = now();
    if (deleted) recordSandbox({ id: s.id, deleted_at: at.toISOString() }, file);
    if (made >= sinceMs || deleted) used.push({ id: s.id, name: s.name, seconds: Math.max(0, Math.round((at.getTime() - made) / 1000)), deleted });
  }
  return used;
}
