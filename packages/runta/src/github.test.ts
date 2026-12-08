import { describe, expect, it } from "vitest";
import type { Account } from "./playground.ts";
import { baseBranch, parseGithubUrl, runtaGithubRepo } from "./github.ts";

describe("parseGithubUrl", () => {
  it("reads owner and name from https and ssh remotes", () => {
    for (const url of [
      "https://github.com/hrithikkoduri/airline-agent-playground.git",
      "https://github.com/hrithikkoduri/airline-agent-playground",
      "https://x-access-token@github.com/hrithikkoduri/airline-agent-playground.git",
      "git@github.com:hrithikkoduri/airline-agent-playground.git",
      "ssh://git@github.com/hrithikkoduri/airline-agent-playground.git",
    ])
      expect(parseGithubUrl(url)).toEqual({ owner: "hrithikkoduri", name: "airline-agent-playground" });
  });

  it("ignores anything that isn't GitHub", () => {
    for (const url of ["/Users/me/dev/airline-agent", "https://gitlab.com/a/b.git", "https://github.com.evil.com/a/b.git"]) expect(parseGithubUrl(url)).toBeUndefined();
  });
});

describe("baseBranch", () => {
  it("is the laptop's branch when GitHub has it, else the default branch", () => {
    expect(baseBranch("m5-plan", ["main", "m5-plan"], "main")).toBe("m5-plan");
    expect(baseBranch("local-only", ["main"], "main")).toBe("main");
    expect(baseBranch(undefined, ["main"], "main")).toBe("main");
  });
});

describe("runtaGithubRepo", () => {
  const listed = { id: 7, installation_id: 1, owner: "hrithikkoduri", name: "airline-agent-playground", default_branch: "main", private: true };
  const account = (branches: "ok" | "404") =>
    ({
      rest: {
        api: async (_method: string, path: string) => {
          if (path.startsWith("/v2/github/repositories?")) return { data: { repositories: [listed], next_page_token: null } };
          if (path === "/v2/github/repositories/7/branches" && branches === "ok") return { data: { branches: [{ name: "main" }] } };
          throw new Error("404 not_found");
        },
      },
    }) as unknown as Account;
  const repo = { owner: "HrithikKoduri", name: "airline-agent-playground" };

  it("is the listed repo when Runta can read it", async () => {
    expect(await runtaGithubRepo(account("ok"), repo)).toEqual(listed);
  });

  it("is undefined when Runta still lists the repo but can't read it (the GitHub app was uninstalled)", async () => {
    expect(await runtaGithubRepo(account("404"), repo)).toBeUndefined();
  });
});
