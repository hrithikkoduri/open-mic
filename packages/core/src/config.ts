// agent-playground.yaml in the user's repo: how to set up and talk to their agent on the agent computer.
import { z } from "zod";

export const LlmProvider = z.object({
  provider: z.enum(["openai", "anthropic"]),
  /** The only hosts the agent computer may reach. */
  host: z.string().min(1),
  /** Env var the agent reads its key from; set to "stub" in the VM and swapped at Runta's gateway. */
  env: z.string().regex(/^[A-Z_][A-Z0-9_]*$/),
});

export const Service = z.object({
  name: z.string().min(1),
  /** Env vars that point the agent at the fake service instead of the real one. */
  env: z.record(z.string(), z.string()).default({}),
});

/** A long-running process started on the agent computer before any conversation (server, worker, database). */
export const StartProcess = z.object({
  name: z.string().min(1),
  run: z.string().min(1),
  /** Command that exits 0 once the process is ready. */
  ready: z.string().min(1).optional(),
});

/** Where the agent's own sandbox runs (SPEC 5.2.1). */
export const Sandbox = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("none") }),
  z.object({ mode: z.literal("local") }),
  z.object({ mode: z.literal("runta") }),
  /** An outside provider: its host is allowlisted and its key swapped at the gateway. Partly sealed. */
  z.object({ mode: z.literal("external"), host: z.string().min(1), env: z.string().regex(/^[A-Z_][A-Z0-9_]*$/) }),
]);

export const AgentConfig = z.object({
  setup: z.array(z.string()).default([]),
  start: z.array(StartProcess).default([]),
  /** Command that starts one adapter process per conversation (see protocol.ts). */
  adapter: z.string().min(1),
  llm: z.array(LlmProvider).min(1),
  services: z.array(Service).default([]),
  sandbox: Sandbox.default({ mode: "none" }),
});

export type LlmProvider = z.infer<typeof LlmProvider>;
export type Service = z.infer<typeof Service>;
export type StartProcess = z.infer<typeof StartProcess>;
export type Sandbox = z.infer<typeof Sandbox>;
export type AgentConfig = z.infer<typeof AgentConfig>;
