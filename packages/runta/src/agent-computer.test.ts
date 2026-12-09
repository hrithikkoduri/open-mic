import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keySecretName, networkPlan } from "./network.ts";
import { repoArchive } from "./repo-archive.ts";
import { systemdRunCommand } from "./shell.ts";

describe("networkPlan", () => {
  const openai = { name: "openai", kind: "openai" as const, key_env: "OPENAI_API_KEY", models: [] };
  it("allows only the endpoints' hosts and swaps each endpoint's key in", () => {
    const plan = networkPlan([openai], { openai: "sec_1" });
    expect(plan.allowedHosts).toEqual(["api.openai.com"]);
    expect(plan.secretRules).toEqual([{ secret_id: "sec_1", egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }]);
  });

  it("sends Anthropic's key as x-api-key and an OpenAI-compatible endpoint's as a Bearer header on its own host", () => {
    const plan = networkPlan(
      [
        { name: "claude", kind: "anthropic", key_env: "ANTHROPIC_API_KEY", models: [] },
        { name: "parasail", kind: "openai-compatible", base_url: "https://api.parasail.io/v1", key_env: "LLM_API_KEY", models: [] },
      ],
      { claude: "sec_a", parasail: "sec_p" },
    );
    expect(plan.allowedHosts).toEqual(["api.anthropic.com", "api.parasail.io"]);
    expect(plan.secretRules.map((r) => [r.secret_id, r.egress_rules[0].host_pattern, r.egress_rules[0].name])).toEqual([
      ["sec_a", "api.anthropic.com", "x-api-key"],
      ["sec_p", "api.parasail.io", "Authorization"],
    ]);
  });

  it("says to run openmic keys when a key is missing", () => {
    expect(() => networkPlan([openai], {})).toThrow('no key stored for the LLM endpoint "openai": run `openmic keys`');
  });

  it("names key secrets so they don't clash with Runta's own OPENAI_API_KEY (FRICTION #16)", () => {
    expect(keySecretName("openai")).toBe("openmic-openai");
  });
});

describe("systemdRunCommand", () => {
  it("stops an old unit first and quotes the command, directory and env", () => {
    const cmd = systemdRunCommand("openmic-start-server", "uvicorn main:app --port 8000", { cwd: "/work/repo", env: { OPENAI_API_KEY: "stub", NOTE: "it's" } });
    expect(cmd).toMatch(/^systemctl stop openmic-start-server 2>\/dev\/null; /);
    expect(cmd).toContain("--working-directory='/work/repo'");
    expect(cmd).toContain("--setenv='OPENAI_API_KEY=stub'");
    expect(cmd).toContain(`--setenv='NOTE=it'\\''s'`);
    expect(cmd).toContain("sh -c 'uvicorn main:app --port 8000'");
  });
});

describe("repoArchive", () => {
  it("takes tracked and new files, but not ignored ones or .env", () => {
    const repo = mkdtempSync(join(tmpdir(), "openmic-git-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: repo });
    git("init", "-q");
    writeFileSync(join(repo, ".gitignore"), "node_modules/\n");
    writeFileSync(join(repo, "main.py"), "print(1)\n");
    git("add", ".");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
    writeFileSync(join(repo, "new.py"), "print(2)\n"); // uncommitted
    writeFileSync(join(repo, ".env"), "OPENAI_API_KEY=sk-real\n"); // not ignored, but never uploaded
    writeFileSync(join(repo, ".env.example"), "OPENAI_API_KEY=\n");
    execFileSync("mkdir", ["-p", join(repo, "node_modules")]);
    writeFileSync(join(repo, "node_modules", "big.js"), "x");
    const { path, files } = repoArchive(repo);
    expect(files.sort()).toEqual([".env.example", ".gitignore", "main.py", "new.py"]);
    expect(execFileSync("tar", ["-tzf", path], { encoding: "utf8" }).trim().split("\n").sort()).toEqual([".env.example", ".gitignore", "main.py", "new.py"]);
  });
});
