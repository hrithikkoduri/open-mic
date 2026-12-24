import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AuditRecord, NewAudit } from "../../packages/core/src/audit-record.ts";
import * as ours from "../../packages/mcp/src/audit/secrets.ts";
// @ts-expect-error the site is plain JavaScript
import { AUDITS } from "./test-audits.mjs";
// @ts-expect-error the site is plain JavaScript
import { toRecord } from "./record.mjs";
// @ts-expect-error the site is plain JavaScript
import * as theirs from "./secrets.mjs";
// @ts-expect-error the site is plain JavaScript
import { audit, EDITION, savedAudit } from "./service.mjs";
// @ts-expect-error the site is plain JavaScript
import { plainWords, sounds } from "./plain.mjs";
// @ts-expect-error the site is plain JavaScript
import { auditKey, defaultStore, folderStore } from "./store.mjs";

const example = AUDITS[2];
const NOW = new Date("2026-12-24T10:00:00Z");
const usage = { input: 60_000, cached: 0, output: 10_000 }; // $0.60
function reading(sha: string) {
  const calls: string[] = [];
  const { facts, plain, keys: _k, read_at: _r, ...found } = example;
  return {
    calls,
    read: {
      repoFacts: async () => ({ ...facts, sha }),
      repoFiles: async () => new Map([["a.py", `key = "sk-proj-${"a1B2".repeat(8)}"`]]),
      auditRepo: async (o: { facts: object }) => (calls.push("audit"), { ...found, facts: o.facts, usage, missing: [] }),
      plainWords: async () => ({ plain, usage: { input: 0, cached: 0, output: 0 } }),
    },
  };
}
const env = { OPENAI_API_KEY: "k" };

describe("the website's audits", () => {
  it("hands every example over in the app's own shape", () => {
    for (const a of AUDITS) {
      const { version: _v, repo, read_at: _r, ...rest } = toRecord(a);
      expect(() => NewAudit.parse(rest)).not.toThrow();
      for (const f of rest.findings) expect(f.scenario).toBeTruthy();
      expect(repo.slug).toBe(a.facts.slug);
    }
    expect(AuditRecord.shape.version.value).toBe(1);
  });

  it("reads a version of the code once, keeps it under the repo's name, and reads again when the code changed", async () => {
    const store = folderStore(mkdtempSync(join(tmpdir(), "audits-")));
    const first = reading("newsha");
    const done = await audit(example.facts.slug, { store, env, now: () => NOW, read: first.read });
    expect(done.keys).toBe(1);
    await audit(example.facts.slug, { store, env, now: () => NOW, read: first.read });
    expect(first.calls).toHaveLength(1);
    expect((await savedAudit(example.facts.slug.toUpperCase(), { store })).facts.sha).toBe("newsha");
    const later = reading("newer");
    await audit(example.facts.slug, { store, env, now: () => NOW, read: later.read });
    expect(later.calls).toHaveLength(1);
  });

  it("reads a repo again when audits got better, and keeps the older one when it can't", async () => {
    const store = folderStore(mkdtempSync(join(tmpdir(), "open-mic-site-")));
    const { edition: _e, ...older } = example;
    await store.write(auditKey(example.facts.slug), older);
    const go = reading(example.facts.sha);
    const broken = { ...go.read, auditRepo: async () => Promise.reject(new Error("no credit")) };
    expect((await audit(example.facts.slug, { store, env, now: () => NOW, read: broken })).edition).toBeUndefined();
    expect((await audit(example.facts.slug, { store, env, now: () => NOW, read: go.read })).edition).toBe(EDITION);
    await audit(example.facts.slug, { store, env, now: () => NOW, read: go.read });
    expect(go.calls).toEqual(["audit"]);
  });

  it("wants scenarios that sound like a person, and writes the others once more or leaves them out", async () => {
    for (const a of AUDITS) for (const t of a.plain.tests) expect(sounds(t.scenario, a.tools), t.scenario).toBe(true);
    expect(sounds("Someone says “let me talk to an agent”.")).toBe(true);
    for (const bad of ["Someone uses a task that calls several functions.", "Someone says “hi there” and more than one agent answers.", "Someone cancels a flight."]) expect(sounds(bad), bad).toBe(false);
    const wrote = (tests: string[], again: string[]) => {
      const answers = [{ ...example.plain, tests: example.plain.tests.map((t: object, i: number) => ({ ...t, scenario: tests[i] })) }, { scenarios: again }];
      const asked: string[] = [];
      const fetchFn = async (_: string, o: { body: string }) => {
        asked.push(o.body);
        return Response.json({ output: [{ content: [{ type: "output_text", text: JSON.stringify(answers[asked.length - 1]) }] }], usage: { input_tokens: 10, output_tokens: 5 } });
      };
      return plainWords(example, { apiKey: "k", fetchFn }).then((r: { plain: { tests: Array<{ scenario: string }> }; usage: { input: number } }) => ({ said: r.plain.tests.map((t) => t.scenario), asked: asked.length, input: r.usage.input }));
    };
    const good = "Someone says “cancel my flight”.";
    expect(await wrote([good, good, good, good], [])).toEqual({ said: [good, good, good, good], asked: 1, input: 10 });
    expect(await wrote([good, "It calls a function.", good, "Nobody speaks."], ["Someone says “move my seat”.", "A tool fails."])).toEqual({ said: [good, "Someone says “move my seat”.", good, ""], asked: 2, input: 20 });
  });

  it("stops at the day's limit, and starts again the next day", async () => {
    const store = folderStore(mkdtempSync(join(tmpdir(), "audits-")));
    const day = (sha: string, now = NOW) => audit(example.facts.slug, { store, env: { ...env, AUDIT_DAY_USD: "1" }, now: () => now, read: reading(sha).read });
    await day("one");
    await day("two");
    await expect(day("three")).rejects.toThrow("all the repos we can today");
    await day("three", new Date("2026-12-25T00:00:01Z"));
  });

  it("has no audit of a repo nobody asked about, however well known it is", async () => {
    const store = folderStore(mkdtempSync(join(tmpdir(), "audits-")));
    for (const a of AUDITS) expect(await savedAudit(a.facts.slug, { store })).toBeUndefined();
    const one = reading("sha");
    await audit(example.facts.slug, { store, env, read: one.read });
    expect(one.calls.length).toBeGreaterThan(0); // read for real
  });

  it("reads nothing while there is nowhere to keep an audit", async () => {
    const store = defaultStore({ VERCEL: "1" });
    const one = reading("newsha");
    await expect(audit(example.facts.slug, { store, env, read: one.read })).rejects.toThrow("right now");
    expect(one.calls).toEqual([]);
  });

  it("looks for leaked keys exactly as the app does", () => {
    const text = ["sk-ant-" + "a1".repeat(15), "sk-proj-" + "a1B2".repeat(8), "ghp_" + "a1".repeat(16), "AKIA" + "A1B2C3D4E5F6G7H8", "mask-image-sk-your-key-here", "xoxb-1234567890-abc"].join("\n");
    expect(theirs.findSecrets(text)).toEqual(ours.findSecrets(text));
    expect(theirs.findSecrets(text).length).toBeGreaterThan(3);
    expect(String(theirs.TEST_FILE)).toBe(String(ours.TEST_FILE));
  });
});
