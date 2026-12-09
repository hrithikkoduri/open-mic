// `apl-harness serve`: the harness plus the fake service, for one agent repo on the agent computer.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { activePlan, AgentConfig, Plan, planFile, playgroundEndpoint, recordingsFile, type PlaygroundRef } from "@agent-playground/core";
import { parse } from "yaml";
import { startHarness, type Harness } from "./daemon.ts";
import { startFakeService, type ActiveTask } from "./fake-service.ts";
import { Recordings } from "./recordings.ts";
import { llmCaller, type LlmCaller } from "./llm-call.ts";
import { llmReplyWriter, type ReplyWriter } from "./reply-writer.ts";

function readPlan(pg: PlaygroundRef): Plan | undefined {
  const file = planFile(pg);
  return existsSync(file) ? activePlan(Plan.parse(parse(readFileSync(file, "utf8")))) : undefined;
}

/** Briefs and facts for a task, from the plan as it is now (it can change between rounds). */
export function taskFromPlan(pg: PlaygroundRef, taskId: string): ActiveTask | undefined {
  const plan = readPlan(pg);
  const task = plan?.tasks.find((t) => t.id === taskId);
  return plan && task ? { task_id: taskId, briefs: plan.services, facts: task.service_facts, variation: plan.fake_service?.variation, faults: plan.fake_service?.faults } : undefined;
}

export async function serve({
  repoDir,
  playground,
  socketPath,
  fakePort = 7071,
  writeReply,
  callLlm,
}: {
  repoDir: string;
  playground: string;
  socketPath: string;
  fakePort?: number;
  writeReply?: ReplyWriter;
  callLlm?: LlmCaller;
}): Promise<Harness> {
  const pg = { repo: repoDir, name: playground };
  const config = AgentConfig.parse(parse(readFileSync(join(repoDir, "agent-playground.yaml"), "utf8")));
  const plan = readPlan(pg);
  // The simulated user, judge and fake services all call the playground's own endpoint (the plan's llm, else the default).
  const call = callLlm ?? llmCaller(playgroundEndpoint(config, plan?.llm));
  const writer = writeReply ?? llmReplyWriter({ model: plan?.fake_service?.model ?? plan?.simulator.model ?? "gpt-5.4-mini", call });
  const fakeService = await startFakeService({ port: fakePort, recordings: new Recordings(recordingsFile(repoDir)), writeReply: writer });
  return startHarness({ socketPath, repoDir, config, fakeService, callLlm: call, loadTask: (taskId) => taskFromPlan(pg, taskId) });
}
