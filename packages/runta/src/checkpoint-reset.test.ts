import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { restoreFresh, saveCheckpoint, type Restorable } from "./checkpoint-reset.ts";
import { runtaTokenPaths } from "./playground-computer.ts";

const network = { allowedHosts: ["api.openai.com"], secretRules: [{ secret_id: "s-1", egress_rules: [] }] };

function computer(id: string, log: string[], files: Record<string, string> = {}): Restorable {
  return {
    id,
    name: "open-mic-agent-dexter-aaaaaa--trusted-research",
    exec: async (cmd) => {
      const text = Array.isArray(cmd) ? cmd.join(" ") : String(cmd);
      if (text.includes("cat ")) return { exitCode: files.recorded ? 0 : 1, stdoutText: files.recorded ?? "", stderrText: "" };
      if (text.includes("github.com")) return { exitCode: 0, stdoutText: "", stderrText: "" }; // blocked: the lock holds
      return { exitCode: 0, stdoutText: "", stderrText: "" };
    },
    files: { write: async (path, content) => void log.push(`${id} write ${path} ${String(content)}`), upload: async () => {} },
    egress: { setPolicy: async (p) => void log.push(`${id} lock ${p.allowedHosts.join(",")}`) },
    updateIdleSuspendAfterSecs: async () => {},
    delete: async () => void log.push(`${id} delete`),
    checkpoints: { create: async (_kind, name) => (log.push(`${id} checkpoint ${name}`), { id: "cp-1" }) },
    restore: async (cp, opts) => (log.push(`${id} restore ${cp} as ${opts?.name} locked ${opts?.egressPolicy?.allowedHosts}`), computer("rt-new", log)),
  };
}

describe("checkpoint reset", () => {
  it("saves the locked computer once, with the network lock to put back", async () => {
    const log: string[] = [];
    const file = join(mkdtempSync(join(tmpdir(), "open-mic-cp-")), "cp.json");
    await saveCheckpoint(computer("rt-old", log), network, file);
    expect(log).toEqual(["rt-old checkpoint open-mic-agent-dexter-aaaaaa--trusted-research-ready"]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ checkpoint_id: "cp-1", network });
  });

  it("deletes the old computer, restores under its name, puts the lock and key rules back, and carries the recordings", async () => {
    const log: string[] = [];
    const pinned = join(mkdtempSync(join(tmpdir(), "open-mic-cp-")), "pinned.json");
    writeFileSync(pinned, JSON.stringify({ name: "agent", id: "rt-old", secret_ids: {} }));
    const patched: Array<[string, object]> = [];
    const fresh = await restoreFresh(computer("rt-old", log, { recorded: '{"a":1}' }), { checkpoint_id: "cp-1", network }, async (id, body) => void patched.push([id, body]), pinned);
    expect(fresh.id).toBe("rt-new");
    expect(patched).toEqual([["rt-new", { secret_configuration: network.secretRules }]]);
    expect(log).toEqual([
      "rt-old delete",
      "rt-old restore cp-1 as open-mic-agent-dexter-aaaaaa--trusted-research locked api.openai.com",
      "rt-new lock api.openai.com",
      'rt-new write /work/repo/.open-mic/recorded-replies.json {"a":1}',
    ]);
    expect(JSON.parse(readFileSync(pinned, "utf8")).id).toBe("rt-new");
  });

  it("tries again while Runta still holds the deleted computer's name", async () => {
    const log: string[] = [];
    let refusals = 2;
    const old = computer("rt-old", log);
    const restore = old.restore;
    old.restore = async (cp, opts) => {
      if (refusals-- > 0) throw Object.assign(new Error("a runtime with this name exists"), { code: "already_exists" });
      return restore(cp, opts);
    };
    const fresh = await restoreFresh(old, { checkpoint_id: "cp-1", network }, async () => undefined, "/nonexistent/pinned.json");
    expect(fresh.id).toBe("rt-new");
  }, 15_000);

  it("widens the playground computer's token only for checkpoint reset", () => {
    expect(runtaTokenPaths(false, "rt-1")).toEqual(["/v2/runtimes/rt-1*"]);
    expect(runtaTokenPaths(true, "rt-1")).toEqual(["/v2/runtimes*", "/v2/checkpoints*"]);
  });
});
