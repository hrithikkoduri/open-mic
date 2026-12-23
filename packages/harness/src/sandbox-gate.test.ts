import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gate, liveSandboxes, lockCreate, madeId, readSandboxLines, recordSandbox, sandboxesDone } from "./sandbox-gate.ts";

describe("the sandbox gate", () => {
  const made = new Set(["rt-made"]);
  it("lets the agent make a computer and use the ones it made, nothing else", () => {
    expect(gate("POST", "/v2/runtimes", made)).toEqual({ kind: "create" });
    expect(gate("GET", "/v2/runtimes/rt-made", made)).toEqual({ kind: "pass" });
    expect(gate("GET", "/v2/runtimes/rt-made/exec/stream", made)).toEqual({ kind: "pass" });
    expect(gate("DELETE", "/v2/runtimes/rt-made?x=1", made)).toEqual({ kind: "pass" });
    for (const [m, p] of [["GET", "/v2/runtimes"], ["DELETE", "/v2/runtimes/rt-users-own"], ["GET", "/v2/secrets"], ["GET", "/v2/checkpoints"]])
      expect(gate(m, p, made).kind).toBe("refuse");
  });

  it("makes every create network-locked and named as a sandbox, and drops a checkpoint", () => {
    const body = JSON.parse(lockCreate(JSON.stringify({ name: "py", egress_policy: { mode: "denylist", denied_hosts: [] }, checkpoint_id: "cp-users" })));
    expect(body).toEqual({ name: "open-mic-sandbox-py", egress_policy: { mode: "allowlist", allowed_hosts: [] } });
    expect(JSON.parse(lockCreate("")).name).toBe("open-mic-sandbox-sandbox");
  });

  it("reads the new computer's id from Runta's reply", () => {
    expect(madeId(JSON.stringify({ data: { id: "rt-1" } }))).toBe("rt-1");
    expect(madeId("not json")).toBeUndefined();
  });

  it("deletes the sandboxes still there after a conversation, by id, and says how long each ran", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "open-mic-sbx-")), "sbx.jsonl");
    recordSandbox({ id: "rt-old", made_at: "2026-12-22T00:00:00.000Z" }, file);
    recordSandbox({ id: "rt-old", deleted_at: "2026-12-22T00:01:00.000Z" }, file);
    recordSandbox({ id: "rt-1", name: "open-mic-sandbox-py", made_at: "2026-12-22T01:00:00.000Z" }, file);
    const deleted: string[] = [];
    const used = await sandboxesDone(Date.parse("2026-12-22T00:30:00Z"), async (id) => (deleted.push(id), true), file, () => new Date("2026-12-22T01:02:00.000Z"));
    expect(deleted).toEqual(["rt-1"]);
    expect(used).toEqual([{ id: "rt-1", name: "open-mic-sandbox-py", seconds: 120, deleted: true }]);
    expect([...liveSandboxes(readSandboxLines(file)).keys()]).toEqual([]);
  });
});
