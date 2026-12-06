// agent-playground.yaml in the user's repo: how to set up and talk to their agent on the bench.
import { z } from "zod";

export const LlmProvider = z.object({
  provider: z.enum(["openai", "anthropic"]),
  /** The only hosts the bench may reach. */
  host: z.string().min(1),
  /** Env var the agent reads its key from; set to "stub" in the VM and swapped at Runta's gateway. */
  env: z.string().regex(/^[A-Z_][A-Z0-9_]*$/),
});

export const Service = z.object({
  name: z.string().min(1),
  /** Env vars that point the agent at the fixture mock server instead of the real service. */
  env: z.record(z.string(), z.string()).default({}),
});

export const AgentConfig = z.object({
  setup: z.array(z.string()).default([]),
  /** Command that starts one adapter process per conversation (see protocol.ts). */
  adapter: z.string().min(1),
  llm: z.array(LlmProvider).min(1),
  services: z.array(Service).default([]),
});

export type LlmProvider = z.infer<typeof LlmProvider>;
export type Service = z.infer<typeof Service>;
export type AgentConfig = z.infer<typeof AgentConfig>;
