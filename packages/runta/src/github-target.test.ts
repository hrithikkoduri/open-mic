import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { githubStep, nextStep, readTarget, skipGithub, wantPullRequest, writeTarget } from "./github-target.ts";

const login = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("./github.ts", async (original) => ({ ...(await original<typeof import("./github.ts")>()), laptopGithubToken: () => login.token }));
afterEach(() => (login.token = undefined));

const session = () => {
  const repo = mkdtempSync(join(tmpdir(), "open-mic-target-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/agent.git"], { cwd: repo });
  mkdirSync(join(repo, ".open-mic", "refunds"), { recursive: true });
  return { repo, name: "refunds" };
};
const mine = { owner: "maya", name: "agent" };
const acme = { owner: "acme", name: "agent" };

describe("how the pull request is opened", () => {
  it("is Runta's whenever Runta reaches the repo", () => {
    expect(nextStep({ state: "reached", repo: {} as never, branches: [] }, true)).toEqual({ via: "runta" });
  });

  it("asks the user only for what is theirs to do", () => {
    expect(nextStep({ state: "connect" }, true)).toEqual({ ask: "connect" });
    expect(nextStep({ state: "add", page: "https://github.com/x" }, true)).toEqual({ ask: "add", page: "https://github.com/x" });
  });

  it("asks to approve GitHub again when Runta's list is behind, and only once", () => {
    expect(nextStep({ state: "unseen" }, true)).toEqual({ ask: "refresh" });
    expect(nextStep({ state: "unseen" }, true, true)).toEqual({ via: "login" });
    expect(nextStep({ state: "unseen" }, false, true)).toEqual({ via: "none" });
  });
});

describe("skipping GitHub", () => {
  it("leaves it to their own login when there is one, and to nobody when there isn't", () => {
    login.token = "gho_x";
    expect(skipGithub(session()).via).toBe("login");
    login.token = undefined;
    expect(skipGithub(session()).via).toBe("none");
  });

  it("keeps the fork that was settled, and asks again once they want the pull request", async () => {
    const pg = session();
    writeTarget(pg, { repo: mine, fork_of: acme });
    skipGithub(pg);
    expect(await githubStep(pg, undefined)).toMatchObject({ target: "maya/agent", fork_of: "acme/agent", mine: false, via: "none" });
    wantPullRequest(pg);
    expect(readTarget(pg)).toMatchObject({ repo: mine, fork_of: acme, wanted: true });
    expect(readTarget(pg)?.via).toBeUndefined();
  });

  it("doesn't take someone else's repo for theirs because they skipped before it could be told", () => {
    const pg = session();
    skipGithub(pg);
    expect(readTarget(pg)).toMatchObject({ repo: acme, unsettled: true });
    wantPullRequest(pg);
    expect(readTarget(pg)?.unsettled).toBe(true);
  });
});
