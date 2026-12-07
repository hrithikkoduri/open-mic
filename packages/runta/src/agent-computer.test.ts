import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keySecretName, networkPlan } from "./network.ts";
import { repoArchive } from "./repo-archive.ts";
import { systemdRunCommand } from "./shell.ts";

describe("networkPlan", () => {
  it("allows only the LLM hosts and swaps the key per provider", () => {
    const plan = networkPlan([{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }], { openai: "sec_1" });
    expect(plan.allowedHosts).toEqual(["api.openai.com"]);
    expect(plan.secretRules).toEqual([{ secret_id: "sec_1", egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }]);
  });

  it("adds OpenAI for the fake service when the agent only uses Anthropic", () => {
    const plan = networkPlan([{ provider: "anthropic", host: "api.anthropic.com", env: "ANTHROPIC_API_KEY" }], { anthropic: "sec_a", openai: "sec_o" });
    expect(plan.allowedHosts).toEqual(["api.anthropic.com", "api.openai.com"]);
    expect(plan.secretRules.find((r) => r.secret_id === "sec_a")!.egress_rules[0]).toMatchObject({ name: "x-api-key", value_template: "${secret}" });
  });

  it("says which key to set when one is missing", () => {
    expect(() => networkPlan([{ provider: "openai", host: "api.openai.com", env: "OPENAI_API_KEY" }], {})).toThrow("apl key set openai");
  });

  it("names key secrets so they don't clash with Runta's own OPENAI_API_KEY (FRICTION #16)", () => {
    expect(keySecretName("openai")).toBe("agent-playground-openai");
  });
});

describe("systemdRunCommand", () => {
  it("stops an old unit first and quotes the command, directory and env", () => {
    const cmd = systemdRunCommand("apl-start-server", "uvicorn main:app --port 8000", { cwd: "/work/repo", env: { OPENAI_API_KEY: "stub", NOTE: "it's" } });
    expect(cmd).toMatch(/^systemctl stop apl-start-server 2>\/dev\/null; /);
    expect(cmd).toContain("--working-directory='/work/repo'");
    expect(cmd).toContain("--setenv='OPENAI_API_KEY=stub'");
    expect(cmd).toContain(`--setenv='NOTE=it'\\''s'`);
    expect(cmd).toContain("sh -c 'uvicorn main:app --port 8000'");
  });
});

describe("repoArchive", () => {
  it("takes tracked and new files, but not ignored ones or .env", () => {
    const repo = mkdtempSync(join(tmpdir(), "apl-git-"));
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
