import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvedSince, githubConnectPage } from "./github-connect.ts";
import type { Account } from "./playground.ts";

const runta = () => {
  const requests = new Map<string, string>();
  const api = async (method: string, path: string) => {
    if (method === "POST") {
      const id = `req-${requests.size + 1}`;
      requests.set(id, "pending");
      return { data: { request_id: id, lifecycle: { status: "pending", authorization_url: `https://runta/${id}` } } };
    }
    return { data: { lifecycle: { status: requests.get(path.split("/").at(-1)!) } } };
  };
  return { acct: { rest: { api } } as unknown as Account, requests };
};

describe("the page to connect GitHub", () => {
  beforeEach(() => void vi.stubEnv("OPEN_MIC_CONFIG_DIR", mkdtempSync(join(tmpdir(), "open-mic-connect-"))));
  afterEach(() => vi.unstubAllEnvs());

  it("is the same one until it has been used, and then a new one", async () => {
    const { acct, requests } = runta();
    expect(await githubConnectPage(acct)).toBe("https://runta/req-1");
    expect(await githubConnectPage(acct)).toBe("https://runta/req-1");
    requests.set("req-1", "installed");
    expect(await githubConnectPage(acct)).toBe("https://runta/req-2");
  });

  it("counts as approved only when that was after the repo was there", async () => {
    const { acct, requests } = runta();
    expect(await approvedSince(acct, 0)).toBe(false);
    await githubConnectPage(acct, 1000);
    expect(await approvedSince(acct, 500)).toBe(false); // still on GitHub
    requests.set("req-1", "installed");
    expect(await approvedSince(acct, 500)).toBe(true);
    expect(await approvedSince(acct, 2000)).toBe(false); // the fork was made later
  });
});
