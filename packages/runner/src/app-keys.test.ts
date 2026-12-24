import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keptKeys, keysOnRunta, removalOrder, removeKeys, type Secret } from "./app-keys.ts";

/** A Runta account that only remembers what was asked of it. */
const fake = vi.hoisted(() => ({ secrets: [] as Array<{ id: string; displayName: string }>, deleted: [] as string[], refuse: "" }));
vi.mock("@open-mic/runta", async (original) => {
  const real = await original<typeof import("@open-mic/runta")>();
  const runta = {
    secrets: {
      list: async () => fake.secrets,
      delete: async (id: string) => {
        if (id === fake.refuse) throw new Error("Runta is busy");
        fake.deleted.push(id);
      },
    },
    runtimes: { list: async () => [] },
  };
  return { ...real, account: () => (real.loadRuntaToken(), { runta, rest: { api: async () => ({ data: [] }) } }) };
});

const secret = (displayName: string, id = displayName): Secret => ({ id, displayName });

describe("the keys kept on Runta", () => {
  it("lists only Open Mic's own, never another app's", () => {
    const keys = keysOnRunta([secret("runta-github:abc:token"), secret("stripe-live"), secret("open-mic-openai")], new Map(), new Map());
    expect(keys.map((k) => k.id)).toEqual(["key:openai"]);
  });

  it("names the provider, from the agent's own config first", () => {
    const providers = new Map([["llm", { name: "DeepSeek", page: "https://platform.deepseek.com/api_keys" }]]);
    const [llm, openai, own] = keysOnRunta([secret("open-mic-llm"), secret("open-mic-openai"), secret("open-mic-acme")], new Map(), providers);
    expect(llm).toMatchObject({ name: "DeepSeek", what: "Your agent's model" });
    expect(openai).toMatchObject({ name: "OpenAI", page: "https://platform.openai.com/api-keys" });
    expect(own).toMatchObject({ name: "acme" });
  });

  it("shows GitHub's two forms as one key, with every session that uses either, and leaves Runta's own token to its row", () => {
    const uses = new Map([
      ["g1", ["refunds"]],
      ["g2", ["refunds", "bookings"]],
    ]);
    const keys = keysOnRunta([secret("open-mic-github", "g1"), secret("open-mic-github-basic", "g2"), secret("open-mic-runta")], uses, new Map());
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ id: "github", used_by: ["refunds", "bookings"] });
  });

  it("removes Runta's token last: the others are reached with it", () => {
    expect(removalOrder(["runta", "key:openai", "github", "ssh"])).toEqual(["key:openai", "github", "ssh", "runta"]);
  });
});

describe("removing keys", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "open-mic-keys-test-"));
    vi.stubEnv("OPEN_MIC_CONFIG_DIR", dir);
    vi.stubEnv("RUNTA_TOKEN", "");
    writeFileSync(join(dir, "credentials.json"), JSON.stringify({ runta_token: "rt_test" }));
    Object.assign(fake, {
      secrets: ["open-mic-openai", "open-mic-openai-2", "open-mic-runta", "open-mic-github", "open-mic-github-basic", "runta-github:x:token", "stripe"].map((n) => secret(n)),
      deleted: [],
      refuse: "",
    });
  });
  afterEach(() => vi.unstubAllEnvs());
  const signedIn = () => existsSync(join(dir, "credentials.json"));

  it("deletes the one asked for and nothing with a name like it", async () => {
    expect(await removeKeys(["key:openai"])).toEqual({ removed: ["key:openai"], failed: {} });
    expect(fake.deleted).toEqual(["open-mic-openai"]);
    expect(signedIn()).toBe(true);
  });

  it("removes all of ours, signs out last, and leaves other apps' keys alone", async () => {
    const all = (await keptKeys()).keys.map((k) => k.id);
    expect((await removeKeys(all)).failed).toEqual({});
    expect([...fake.deleted].sort()).toEqual(["open-mic-github", "open-mic-github-basic", "open-mic-openai", "open-mic-openai-2", "open-mic-runta"]);
    expect(fake.deleted.at(-1)).toBe("open-mic-runta");
    expect(signedIn()).toBe(false);
  });

  it("stays signed in when one couldn't be removed, and says which", async () => {
    fake.refuse = "open-mic-openai";
    expect(await removeKeys(["runta", "key:openai", "github"])).toMatchObject({ removed: ["github"], failed: { "key:openai": "Runta is busy", runta: expect.stringContaining("Kept") } });
    expect(signedIn()).toBe(true);
  });
});
