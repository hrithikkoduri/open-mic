import { describe, expect, it } from "vitest";
import { disconnectGithub, connectGithub, installationPage, runtaReach, type Installation, type RuntaRepo } from "./github-app.ts";
import type { Account } from "./playground.ts";

const repo = (id: number, name: string, installation_id = 2, owner = "maya"): RuntaRepo => ({ id, installation_id, owner, name, default_branch: "main", private: false });
const connected = (installation_id: number, repository_selection = "all", account_login = "maya", account_type = "User"): Installation => ({
  installation_id,
  account_login,
  account_type,
  repository_selection,
});

/** Runta's answers: its repos and connections, and which repos' branches it can read. */
const runta = (repositories: RuntaRepo[], installations: Installation[], readable: number[] = repositories.map((r) => r.id)) => {
  const asked: string[] = [];
  const api = async (method: string, path: string) => {
    asked.push(`${method} ${path.replace(/\?.*/, "")}`);
    if (path.startsWith("/v2/github/repositories?")) return { data: { repositories, installations, next_page_token: null } };
    const id = Number(/repositories\/(\d+)\/branches/.exec(path)?.[1]);
    if (id) {
      if (!readable.includes(id)) throw new Error("GitHub installation not found");
      return { data: { branches: [{ name: "main" }] } };
    }
    return { data: {} };
  };
  return { acct: { rest: { api } } as unknown as Account, asked };
};
const reach = (r: ReturnType<typeof runta>, name = "agent", owner = "maya") => runtaReach(r.acct, { owner, name });

describe("what Runta's GitHub app reaches", () => {
  it("counts a repo only when its branches can be read", async () => {
    expect(await reach(runta([repo(1, "Agent")], [connected(2)]))).toMatchObject({ state: "reached", repo: { id: 1 }, branches: ["main"] });
    // Listed on an app that was uninstalled, or under a name from before a rename.
    expect(await reach(runta([repo(1, "agent", 1)], [connected(1, "selected"), connected(2)], []))).toEqual({ state: "unseen" });
  });

  it("asks to connect when nobody connected GitHub for the repo's owner", async () => {
    expect(await reach(runta([], []))).toEqual({ state: "connect" });
    expect(await reach(runta([], [connected(2)]), "agent", "someone-else")).toEqual({ state: "connect" });
  });

  it("points to the page where the repo is ticked, when only some were", async () => {
    expect(await reach(runta([], [connected(7, "selected")]))).toEqual({ state: "add", page: "https://github.com/settings/installations/7" });
    expect(installationPage(connected(8, "selected", "acme", "Organization"))).toBe("https://github.com/organizations/acme/settings/installations/8");
  });

  it("doesn't send the user to tick a repo that everything already covers: Runta's list is behind", async () => {
    expect(await reach(runta([repo(1, "older")], [connected(2)]))).toEqual({ state: "unseen" });
  });

  it("takes an old access away before giving a computer a new one, and doesn't mind when there was none", async () => {
    const r = runta([], []);
    await connectGithub(r.acct, "rt-1", repo(1, "agent"));
    expect(r.asked).toEqual(["DELETE /v2/github/runtime-bindings/rt-1", "POST /v2/github/runtime-bindings"]);
    await expect(disconnectGithub({ rest: { api: async () => Promise.reject(new Error("404")) } } as unknown as Account, "rt-1")).resolves.toBeUndefined();
  });
});
