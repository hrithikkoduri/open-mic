import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { outsideHosts } from "./hosts.ts";

function repoWith(files: Record<string, string>) {
  const repo = mkdtempSync(join(tmpdir(), "open-mic-hosts-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(repo, path, ".."), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  return repo;
}

describe("outsideHosts", () => {
  it("lists every host named in a URL outside comments, LLM providers apart, test-only hosts last", () => {
    const h = outsideHosts(
      repoWith({
        "backend/main.py": ['url = os.getenv("BOOKINGS_URL", "https://bookings.acme-air.com/v1")', "# docs: https://docs.acme-air.com", 'client = OpenAI(base_url="https://api.openai.com/v1")'].join(
          "\n",
        ),
        "src/llm.ts": 'await fetch("https://api.anthropic.com/v1/messages");\nfetch(`https://payments.stripe.com/x`);',
        "src/llm.test.ts": 'mock("https://hooks.slack.com/x"); fetch("https://payments.stripe.com/y"); fetch("https://a.example/z"); fetch("https://api.test/q");',
        "node_modules/x/index.js": 'fetch("https://never-scanned.io")',
        "README.md": "See https://docs.acme-air.com",
      }),
    );
    expect(h.code_files).toBe(3);
    expect(h.llm_hosts).toEqual(["api.anthropic.com", "api.openai.com"]);
    expect(h.other_hosts).toEqual([
      { host: "bookings.acme-air.com", files: ["backend/main.py"], tests_only: false },
      { host: "payments.stripe.com", files: ["src/llm.test.ts", "src/llm.ts"], tests_only: false },
      { host: "hooks.slack.com", files: ["src/llm.test.ts"], tests_only: true },
    ]);
  });
});
