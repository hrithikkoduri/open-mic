// check_plan (SPEC §5.1): validates plan.yaml and agent-playground.yaml, then cross-checks them against each other
// and the price table, and lists the core pairs the seed picks.
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AgentConfig, Plan, priceTable } from "@agent-playground/core";
import { parse } from "yaml";
import type { z } from "zod";
import { crossCheck } from "./cross-check.ts";
import { dependencyWarnings } from "./dependency-check.ts";

export interface CheckResult {
  ok: boolean;
  problems: string[];
  warnings: string[];
  core_pairs: string[];
  possible_pairs: number;
}

async function validate<T>(file: string, schema: z.ZodType<T>): Promise<{ data?: T; problems: string[] }> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return { problems: [`${file}: not found`] };
  }
  let data: unknown;
  try {
    data = parse(text);
  } catch (err) {
    return { problems: [`${file}: not valid YAML (${(err as Error).message})`] };
  }
  const result = schema.safeParse(data);
  return result.success ? { data: result.data, problems: [] } : { problems: result.error.issues.map((i) => `${file}: ${i.path.join(".") || "(root)"}: ${i.message}`) };
}

export async function checkPlan(repo: string): Promise<CheckResult> {
  const plan = await validate(join(repo, ".agent-playground", "plan.yaml"), Plan);
  const config = await validate(join(repo, "agent-playground.yaml"), AgentConfig);
  const result: CheckResult = { ok: false, problems: [...plan.problems, ...config.problems], warnings: [], core_pairs: [], possible_pairs: 0 };
  if (plan.data && config.data) {
    const pricesFile = join(repo, ".agent-playground", "prices.yaml");
    const prices = priceTable(existsSync(pricesFile) ? (parse(readFileSync(pricesFile, "utf8")) as Record<string, unknown>) : {});
    const cross = crossCheck(plan.data, config.data, prices);
    result.problems.push(...cross.problems);
    result.warnings = cross.warnings;
    result.core_pairs = cross.core_pairs;
    result.possible_pairs = cross.possible_pairs;
  }
  result.warnings.push(...dependencyWarnings(repo));
  result.ok = result.problems.length === 0;
  return result;
}
