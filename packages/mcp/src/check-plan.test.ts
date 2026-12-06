import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPlan } from "./check-plan.ts";

async function repoWith(files: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "apl-"));
  await mkdir(join(dir, ".agent-playground"));
  for (const [path, text] of Object.entries(files)) await writeFile(join(dir, path), text);
  return dir;
}

const config = `adapter: node .agent-playground/adapter.mjs
llm:
  - { provider: openai, host: api.openai.com, env: OPENAI_API_KEY }
`;

describe("checkPlan", () => {
  it("reports both files missing", async () => {
    const { ok, problems } = await checkPlan(await repoWith({}));
    expect(ok).toBe(false);
    expect(problems).toHaveLength(2);
    expect(problems.every((p) => p.endsWith("not found"))).toBe(true);
  });

  it("reports schema problems with their path", async () => {
    const repo = await repoWith({ ".agent-playground/plan.yaml": "version: 1\ngoals: []\n", "agent-playground.yaml": config });
    const { ok, problems } = await checkPlan(repo);
    expect(ok).toBe(false);
    expect(problems.some((p) => p.includes("goals"))).toBe(true);
    expect(problems.some((p) => p.includes("agent-playground.yaml"))).toBe(false);
  });

  it("reports invalid YAML instead of throwing", async () => {
    const repo = await repoWith({ ".agent-playground/plan.yaml": "goals: [unclosed", "agent-playground.yaml": config });
    const { problems } = await checkPlan(repo);
    expect(problems[0]).toMatch(/not valid YAML/);
  });
});
