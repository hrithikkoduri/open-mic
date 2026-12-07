// `apl-harness serve`: the harness plus the fake service, for one agent repo on the agent computer.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AgentConfig, Plan } from "@agent-playground/core";
import { parse } from "yaml";
import { startHarness, type Harness } from "./daemon.ts";
import { startFakeService, type ActiveTask } from "./fake-service.ts";
import { Recordings } from "./recordings.ts";
import { openaiReplyWriter, type ReplyWriter } from "./reply-writer.ts";

export const planPath = (repoDir: string) => join(repoDir, ".agent-playground", "plan.yaml");
export const recordingsPath = (repoDir: string) => join(repoDir, ".agent-playground", "recorded-replies.json");

function readPlan(repoDir: string): Plan | undefined {
  const file = planPath(repoDir);
  return existsSync(file) ? Plan.parse(parse(readFileSync(file, "utf8"))) : undefined;
}

/** Briefs and facts for a task, from the plan as it is now (it can change between rounds). */
export function taskFromPlan(repoDir: string, taskId: string): ActiveTask | undefined {
  const plan = readPlan(repoDir);
  const task = plan?.tasks.find((t) => t.id === taskId);
  return plan && task ? { task_id: taskId, briefs: plan.services, facts: task.service_facts } : undefined;
}

export async function serve({ repoDir, socketPath, fakePort = 7071, writeReply }: { repoDir: string; socketPath: string; fakePort?: number; writeReply?: ReplyWriter }): Promise<Harness> {
  const config = AgentConfig.parse(parse(readFileSync(join(repoDir, "agent-playground.yaml"), "utf8")));
  const plan = readPlan(repoDir);
  const writer = writeReply ?? openaiReplyWriter({ model: plan?.fake_service?.model ?? plan?.simulator.model ?? "gpt-5.4-mini" });
  const fakeService = await startFakeService({ port: fakePort, recordings: new Recordings(recordingsPath(repoDir)), writeReply: writer });
  return startHarness({ socketPath, repoDir, config, fakeService, loadTask: (taskId) => taskFromPlan(repoDir, taskId) });
}
