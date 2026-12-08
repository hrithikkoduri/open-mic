// Locking down the agent computer's network (SPEC §3.1, §7): allowlist only the LLM hosts, and swap the
// "stub" key for the real one at Runta's gateway. Never Runta's `environment` secrets: those put the real
// value inside the computer (FRICTION #12, #18).
import type { AgentConfig } from "@agent-playground/core";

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

/** How each provider expects its key. `${secret}` is the only placeholder the API accepts (FRICTION #8). */
const KEY_HEADER: Record<AgentConfig["llm"][number]["provider"], { name: string; value_template: string }> = {
  openai: { name: "Authorization", value_template: "Bearer ${secret}" },
  anthropic: { name: "x-api-key", value_template: "${secret}" },
};

/** Secret names in the user's Runta account, set by `apl key set <provider>`. */
export const keySecretName = (provider: string) => `agent-playground-${provider}`;

/**
 * The fake service writes replies with OpenAI (SPEC §5.3), so OpenAI's host is always allowed and swapped,
 * even for an agent that only uses Anthropic.
 */
export function networkPlan(llm: AgentConfig["llm"], secretIds: Record<string, string>): NetworkPlan {
  const hosts = new Map<string, AgentConfig["llm"][number]["provider"]>();
  for (const l of llm) hosts.set(l.host, l.provider);
  if (![...hosts.values()].includes("openai")) hosts.set("api.openai.com", "openai");
  const byProvider = new Map<string, SecretRule>();
  for (const [host, provider] of hosts) {
    const secret_id = secretIds[provider];
    if (!secret_id) throw new Error(`no ${provider} key: run \`apl key set ${provider}\` in your terminal`);
    const rule = byProvider.get(provider) ?? { secret_id, egress_rules: [] };
    rule.egress_rules.push({ host_pattern: host, action: "header", ...KEY_HEADER[provider] });
    byProvider.set(provider, rule);
  }
  return { allowedHosts: [...hosts.keys()], secretRules: [...byProvider.values()] };
}
