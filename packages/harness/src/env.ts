// The environment the agent runs with on the agent computer (SPEC §3.1, §5.3).
import type { AgentConfig } from "@agent-playground/core";

/**
 * Base env, then fake-service URLs, then every LLM key set to "stub" (Runta's gateway swaps in the real key),
 * then the task id. Real keys that happen to be in the base env are overwritten, never passed through.
 */
export function agentEnv(config: Pick<AgentConfig, "llm" | "services" | "env">, taskId: string, base: Record<string, string | undefined> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) if (v !== undefined) env[k] = v;
  Object.assign(env, config.env);
  for (const service of config.services) Object.assign(env, service.env);
  for (const llm of config.llm) env[llm.key_env] = "stub";
  env.APL_TASK_ID = taskId;
  return env;
}
