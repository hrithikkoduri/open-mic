// check_plan, first cut: shape validation of plan.yaml and agent-playground.yaml.
// Core-pair listing and cross-checks (services without fixtures) come in ROADMAP M5.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentConfig, Plan } from "@agent-playground/core";
import { parse } from "yaml";
import type { z } from "zod";

export interface CheckResult {
  ok: boolean;
  problems: string[];
}

async function validate(file: string, schema: z.ZodType): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return [`${file}: not found`];
  }
  let data: unknown;
  try {
    data = parse(text);
  } catch (err) {
    return [`${file}: not valid YAML (${(err as Error).message})`];
  }
  const result = schema.safeParse(data);
  return result.success ? [] : result.error.issues.map((i) => `${file}: ${i.path.join(".") || "(root)"}: ${i.message}`);
}

export async function checkPlan(repo: string): Promise<CheckResult> {
  const problems = [...(await validate(join(repo, ".agent-playground", "plan.yaml"), Plan)), ...(await validate(join(repo, "agent-playground.yaml"), AgentConfig))];
  return { ok: problems.length === 0, problems };
}
