// Locking down the agent computer's network (SPEC §3.1, §7): allowlist only the LLM hosts, and swap the
// "stub" key for the real one at Runta's gateway. Never Runta's `environment` secrets: those put the real
// value inside the computer.
import { hostOf, keySecretName, SANDBOX_KEY, type LlmEndpoint, type LlmKind, type Sandbox } from "@open-mic/core";
import { RUNTA_API_HOST } from "@open-mic/harness";

/**
 * Runta's token saving (trims large tool outputs before the LLM sees them): every method on, or every method off.
 * Off for the rounds, so they measure the agent as it is; on only for the token-saving check (SPEC §5.5).
 */
export const tokenSavingPolicy = (on: boolean) => ({ json_array_enabled: on, log_enabled: on, search_results_enabled: on, git_diff_enabled: on });

export interface SecretRule {
  secret_id: string;
  egress_rules: Array<{ host_pattern: string; path_pattern?: string; action: "header"; name: string; value_template: string }>;
}

export interface NetworkPlan {
  allowedHosts: string[];
  secretRules: SecretRule[];
}

/** How each kind expects its key. `${secret}` is the only placeholder the API accepts. */
const KEY_HEADER: Record<LlmKind, { name: string; value_template: string }> = {
  openai: { name: "Authorization", value_template: "Bearer ${secret}" },
  "openai-compatible": { name: "Authorization", value_template: "Bearer ${secret}" },
  anthropic: { name: "x-api-key", value_template: "${secret}" },
};

export { keySecretName };

/**
 * The hosts the agent computer may reach, and the key Runta's gateway swaps in for each: every endpoint that needs a
 * key (the agent's, plus OpenAI for the playground's own models when the agent has no endpoint they can use).
 * secretIds: Runta secret id by endpoint name.
 */
export function networkPlan(endpoints: LlmEndpoint[], secretIds: Record<string, string>, sandbox: Sandbox = { mode: "none" }): NetworkPlan {
  const rules: SecretRule[] = [];
  const hosts = new Set<string>();
  for (const e of endpoints) {
    const secret_id = secretIds[e.name];
    if (!secret_id) throw new Error(`no key stored for the LLM endpoint "${e.name}": run \`open-mic keys\` in your agent's repo`);
    const host = hostOf(e);
    hosts.add(host);
    rules.push({ secret_id, egress_rules: [{ host_pattern: host, action: "header", ...KEY_HEADER[e.kind] }] });
  }
  const sandboxRule = sandboxNetwork(sandbox, secretIds);
  if (sandboxRule) {
    hosts.add(sandboxRule.host);
    rules.push(sandboxRule.rule);
  }
  return { allowedHosts: [...hosts], secretRules: rules };
}

/**
 * The agent's sandbox host and its key swap: an external provider's, in the header it expects; or Runta's API with the
 * user's Runta token, which the counting proxy gates to the sandboxes the agent makes (harness sandbox-gate.ts).
 */
function sandboxNetwork(sandbox: Sandbox, secretIds: Record<string, string>): { host: string; rule: SecretRule } | undefined {
  if (sandbox.mode !== "external" && sandbox.mode !== "runta") return undefined;
  const name = sandbox.mode === "external" ? SANDBOX_KEY : "runta";
  const secret_id = secretIds[name];
  if (!secret_id)
    throw new Error(
      sandbox.mode === "external"
        ? `no key stored for the sandbox provider ${sandbox.host}: run \`open-mic keys\` in your agent's repo`
        : "your Runta token isn't stored for the agent's sandboxes: run setup_playground_computer again",
    );
  if (sandbox.mode === "external")
    return { host: sandbox.host, rule: { secret_id, egress_rules: [{ host_pattern: sandbox.host, action: "header", name: sandbox.header, value_template: sandbox.value_template }] } };
  return { host: RUNTA_API_HOST, rule: { secret_id, egress_rules: [{ host_pattern: RUNTA_API_HOST, action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] } };
}
