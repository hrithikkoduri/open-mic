import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codeFacts } from "./code-facts.ts";

function repoWith(files: Record<string, string>) {
  const repo = mkdtempSync(join(tmpdir(), "apl-facts-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(repo, path, ".."), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  return repo;
}

describe("codeFacts", () => {
  it("reads SDKs, models, env reads, hosts, tools and entry points from the code", () => {
    const repo = repoWith({
      "backend/main.py": [
        "import os",
        "from agents import Agent, function_tool",
        "from openai import OpenAI",
        "from fastapi import FastAPI",
        'MODEL = "gpt-5.2"',
        'key = os.environ["OPENAI_API_KEY"]',
        'url = os.getenv("BOOKINGS_URL", "https://bookings.acme-air.com/v1")',
        "# docs: https://github.com/openai/openai-agents-python",
        "@function_tool",
        "def update_seat(confirmation: str, seat: str) -> str:",
        "    return 'ok'",
        "@function_tool(",
        '    name_override="baggage_tool",',
        ")",
        "async def baggage_tool(q: str) -> str:",
        "    return 'ok'",
        "app = FastAPI()",
        'client = OpenAI(base_url="https://api.openai.com/v1")',
      ].join("\n"),
      "web/app.ts": 'import Anthropic from "@anthropic-ai/sdk";\nconst m = "claude-sonnet-5";\nfetch(`https://payments.stripe.com/x`, { headers: { k: process.env.STRIPE_KEY } });',
      "web/next-env.d.ts": "// see https://nextjs.org/docs/basic-features/typescript for more information.",
      "web/package.json": JSON.stringify({ scripts: { dev: "vite", test: "vitest" } }),
      "node_modules/x/index.js": 'fetch("https://never-scanned.io")',
      "README.md": "See https://docs.acme-air.com",
    });
    const f = codeFacts(repo);
    expect(f.sdks).toEqual(["Anthropic SDK", "OpenAI Agents SDK", "OpenAI SDK"]);
    expect(f.models).toEqual(["claude-sonnet-5", "gpt-5.2"]);
    expect(f.env_reads).toEqual(["BOOKINGS_URL", "OPENAI_API_KEY", "STRIPE_KEY"]);
    expect(f.llm_hosts).toEqual(["api.openai.com"]);
    expect(f.other_hosts).toEqual([
      { host: "bookings.acme-air.com", files: ["backend/main.py"] },
      { host: "payments.stripe.com", files: ["web/app.ts"] },
    ]);
    expect(f.tools).toEqual([
      { name: "update_seat", file: "backend/main.py" },
      { name: "baggage_tool", file: "backend/main.py" },
    ]);
    expect(f.entry_points).toEqual(["FastAPI app: backend/main.py", "npm run dev: web/package.json"]);
  });
});
