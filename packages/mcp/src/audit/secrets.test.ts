import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSecrets, mask, scanSecrets } from "./secrets.ts";

// Built at run time so this file never holds a key-shaped string a scanner would flag.
const fake = (prefix: string, n: number) => prefix + "a1B2c3D4e5".repeat(Math.ceil(n / 10)).slice(0, n);
const OPENAI = fake("sk-proj-", 40);
const ANTHROPIC = fake("sk-ant-api03-", 40);
const GITHUB = fake("ghp_", 36);
const RUNTA = `rt_${fake("", 8)}_${fake("", 32)}`;

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, encoding: "utf8" });

describe("findSecrets", () => {
  it("finds each kind once, the most specific kind first, and skips placeholders", () => {
    const found = findSecrets(`OPENAI_API_KEY="${OPENAI}"\nkey = "${ANTHROPIC}"\ntoken=${GITHUB}\nOPENAI_API_KEY=sk-your-key-here-xxxxxxxxxxxxxxxx\nRUNTA_TOKEN=${RUNTA}`);
    expect(found.map((f) => [f.kind, f.line])).toEqual([
      ["OpenAI API key", 1],
      ["Anthropic API key", 2],
      ["GitHub token", 3],
      ["Runta token", 5],
    ]);
  });

  it("ignores key-shaped text inside other words (CSS in a build file)", () => {
    expect(findSecrets('"mask-image-linear-to-r","mask-image-radial-at-center"')).toEqual([]);
  });

  it("counts a private key only with its body: the header alone is a placeholder", () => {
    const body = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7" + "a1B2c3D4e5".repeat(4);
    expect(findSecrets('GITHUB_APP_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----",')).toEqual([]);
    expect(findSecrets(`key = "-----BEGIN RSA PRIVATE KEY-----\\n${body}"`).map((f) => f.kind)).toEqual(["Private key"]);
    expect(findSecrets(`-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`)[0]).toMatchObject({ kind: "Private key", line: 1 });
  });

  it("masks to the first 6 and last 2 characters", () => {
    expect(mask(OPENAI)).toBe(`${OPENAI.slice(0, 6)}…${OPENAI.slice(-2)}`);
    expect(mask(OPENAI)).not.toContain(OPENAI.slice(6, -2));
  });
});

describe("scanSecrets", () => {
  it("reports keys in the code, keys only in history, and .env files git doesn't ignore, all masked", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-secrets-"));
    git(repo, "init", "-q");
    writeFileSync(join(repo, "config.py"), `KEY = "${GITHUB}"\n`);
    writeFileSync(join(repo, "old.py"), `KEY = "${ANTHROPIC}"\n`);
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "first");
    rmSync(join(repo, "old.py"));
    git(repo, "commit", "-qam", "remove the key");
    writeFileSync(join(repo, ".env"), `OPENAI_API_KEY=${OPENAI}\n`);

    const found = scanSecrets(repo);
    expect(found.map((f) => [f.kind, f.where, f.file])).toEqual([
      ["OpenAI API key", "unignored env file", ".env"],
      ["GitHub token", "code", "config.py"],
      ["Anthropic API key", "history", "old.py"],
    ]);
    expect(JSON.stringify(found)).not.toContain(OPENAI);
    expect(found.every((f) => !f.in_test)).toBe(true);
    expect(found[2].commit).toMatch(/^[0-9a-f]{7,}$/);

    mkdirSync(join(repo, "tests"));
    writeFileSync(join(repo, "tests", "fixture.py"), `TOKEN = "${RUNTA}"\n`);
    expect(scanSecrets(repo).find((f) => f.file === "tests/fixture.py")).toMatchObject({ kind: "Runta token", in_test: true });

    writeFileSync(join(repo, ".gitignore"), ".env\n");
    expect(scanSecrets(repo).some((f) => f.file === ".env")).toBe(false); // an ignored .env won't be committed
  });
});
