import { describe, expect, it } from "vitest";
import { baseBranch, githubBasic, githubSecretRules, parseGithubUrl } from "./github.ts";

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

describe("the GitHub login through Runta's gateway", () => {
  it("swaps the token into gh's API calls and into git for this repo only", () => {
    const rules = githubSecretRules({ owner: "o", name: "r" }, "tok", "basic");
    expect(rules[0].egress_rules[0]).toMatchObject({ host_pattern: "api.github.com", value_template: "token ${secret}" });
    expect(rules[1].egress_rules[0]).toMatchObject({ host_pattern: "github.com", path_pattern: "/o/r*", value_template: "Basic ${secret}" });
    expect(Buffer.from(githubBasic("t0k"), "base64").toString()).toBe("x-access-token:t0k");
  });
});
