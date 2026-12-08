// agent-playground.yaml in the user's repo: how to set up and talk to their agent on the agent computer.
import { z } from "zod";

const ENV_NAME = z.string().regex(/^[A-Z_][A-Z0-9_]*$/);
export const LLM_KINDS = ["openai", "anthropic", "openai-compatible"] as const;
export type LlmKind = (typeof LLM_KINDS)[number];
/** Each kind's public API, used when an endpoint gives no base_url. */
export const DEFAULT_BASE_URL: Record<Exclude<LlmKind, "openai-compatible">, string> = { openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com/v1" };

/**
 * One LLM endpoint the agent calls: OpenAI, Anthropic, or any OpenAI-compatible API (OpenRouter, Parasail, a
 * self-hosted server). Its host is the only one the agent computer may reach for it; its key is "stub" inside the
 * agent computer and swapped in at Runta's gateway. Claude Code writes it from the agent's code and the user's answers.
 */
export const LlmEndpoint = z
  .strictObject({
    /** Names the stored key (Runta secret agent-playground-<name>) and lets the plan pick this endpoint. */
    name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by hyphens, like openrouter"),
    kind: z.enum(LLM_KINDS),
    /** Required for openai-compatible; for openai and anthropic, their public API unless set. */
    base_url: z.string().url().optional(),
    /** Env var the agent reads its key from. */
    key_env: ENV_NAME,
    /** Models the agent uses at this endpoint: apl keys checks they exist, and each needs a price. */
    models: z.array(z.string().min(1)).default([]),
    /** Where the user makes a key, shown by apl keys (known for OpenAI, Anthropic, OpenRouter). */
    key_page: z.string().url().optional(),
  })
  .refine((e) => e.kind !== "openai-compatible" || e.base_url, { message: "an openai-compatible endpoint needs base_url", path: ["base_url"] });

export const baseUrlOf = (e: Pick<LlmEndpoint, "kind" | "base_url">) => (e.base_url ?? DEFAULT_BASE_URL[e.kind as Exclude<LlmKind, "openai-compatible">]).replace(/\/+$/, "");
export const hostOf = (e: Pick<LlmEndpoint, "kind" | "base_url">) => new URL(baseUrlOf(e)).host;
/** The Runta secret holding an endpoint's key. */
export const keySecretName = (endpointName: string) => `agent-playground-${endpointName}`;

/** The OpenAI endpoint the playground adds for its own models when the agent has no OpenAI or OpenAI-compatible one. */
export const PLAYGROUND_OPENAI: LlmEndpoint = { name: "openai", kind: "openai", key_env: "OPENAI_API_KEY", models: [] };

export const Service = z.strictObject({
  name: z.string().min(1),
  /** Env vars that point the agent at the fake service instead of the real one. */
  env: z.record(z.string(), z.string()).default({}),
});

/** A long-running process started on the agent computer before any conversation (server, worker, database). */
export const StartProcess = z.strictObject({
  name: z.string().min(1),
  run: z.string().min(1),
  /** Command that exits 0 once the process is ready. */
  ready: z.string().min(1).optional(),
});

/** Where the agent's own sandbox runs (SPEC 5.2.1). */
export const Sandbox = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("none") }),
  z.strictObject({ mode: z.literal("local") }),
  z.strictObject({ mode: z.literal("runta") }),
  /** An outside provider: its host is allowlisted and its key swapped at the gateway. Partly sealed. */
  z.strictObject({ mode: z.literal("external"), host: z.string().min(1), env: z.string().regex(/^[A-Z_][A-Z0-9_]*$/) }),
]);

/**
 * How the agent computer is reset between pairs, so one pair never sees another's changes (SPEC §5.4).
 *   none:       nothing to reset (the agent keeps no state between conversations)
 *   command:    run this command on the agent computer before each pair (e.g. truncate tables, re-run migrations)
 *   checkpoint: snapshot the agent computer after setup, restore it into a fresh computer before each pair
 *               (tested: 51 s to save once, 16 s per restore, running processes survive; the network lock must be
 *               re-applied after each restore, FRICTION #27)
 */
export const Reset = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("none") }),
  z.strictObject({ mode: z.literal("command"), run: z.string().min(1) }),
  z.strictObject({ mode: z.literal("checkpoint") }),
]);

export const AgentConfig = z.strictObject({
  setup: z.array(z.string()).default([]),
  start: z.array(StartProcess).default([]),
  /** Command that starts one adapter process per conversation (see protocol.ts). */
  adapter: z.string().min(1),
  llm: z.array(LlmEndpoint).min(1),
  /** Plain settings the agent reads (not secrets): an endpoint's base URL, its model, feature flags. */
  env: z.record(ENV_NAME, z.string()).default({}),
  services: z.array(Service).default([]),
  sandbox: Sandbox.default({ mode: "none" }),
  reset: Reset.default({ mode: "none" }),
});

export type LlmEndpoint = z.infer<typeof LlmEndpoint>;

/**
 * The endpoint the playground's own models (simulated user, judge, fake services) use: the one the plan names, else the
 * agent's first OpenAI or OpenAI-compatible endpoint, else OpenAI (an Anthropic-only agent needs an OpenAI key too).
 */
export function playgroundEndpoint(config: Pick<AgentConfig, "llm">, named?: string): LlmEndpoint {
  if (named) {
    const found = config.llm.find((e) => e.name === named);
    if (!found) throw new Error(`the plan names the LLM endpoint "${named}", which agent-playground.yaml doesn't have`);
    if (found.kind === "anthropic") throw new Error(`the playground's own models need an OpenAI or OpenAI-compatible endpoint, not "${named}" (anthropic)`);
    return found;
  }
  return config.llm.find((e) => e.kind !== "anthropic") ?? PLAYGROUND_OPENAI;
}

/** Every endpoint that needs a stored key: the agent's, plus OpenAI for the playground when the agent has none it can use. */
export function endpointsNeedingKeys(config: Pick<AgentConfig, "llm">, named?: string): LlmEndpoint[] {
  const own = playgroundEndpoint(config, named);
  return config.llm.some((e) => e.name === own.name) ? config.llm : [...config.llm, own];
}
export type Service = z.infer<typeof Service>;
export type StartProcess = z.infer<typeof StartProcess>;
export type Sandbox = z.infer<typeof Sandbox>;
export type Reset = z.infer<typeof Reset>;
export type AgentConfig = z.infer<typeof AgentConfig>;
