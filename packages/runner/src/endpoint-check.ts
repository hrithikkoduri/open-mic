// What `open-mic keys` checks before saving a key (SPEC §7): that the endpoint accepts it, and that the models the agent uses
// exist there. A refused key is asked for again; a missing model is reported with the closest names the endpoint lists.
import { baseUrlOf, hostOf, type LlmEndpoint } from "@open-mic/core";

export interface EndpointCheck {
  /** Set when the key was refused: the user is asked again. */
  refused?: string;
  /** Models the agent uses that the endpoint doesn't have (each with the closest names it lists), or other notes. */
  problems: string[];
}

/** What people call a provider, and where a key is made there, by host (an endpoint's key_page wins). */
const PROVIDERS: Record<string, { name: string; page: string }> = {
  "api.openai.com": { name: "OpenAI", page: "https://platform.openai.com/api-keys" },
  "api.anthropic.com": { name: "Anthropic", page: "https://platform.claude.com/settings/keys" },
  "openrouter.ai": { name: "OpenRouter", page: "https://openrouter.ai/settings/keys" },
  "api.parasail.io": { name: "Parasail", page: "https://platform.parasail.io/keys" },
  "api.deepseek.com": { name: "DeepSeek", page: "https://platform.deepseek.com/api_keys" },
  "api.fireworks.ai": { name: "Fireworks", page: "https://app.fireworks.ai/settings/users/api-keys" },
  "api.groq.com": { name: "Groq", page: "https://console.groq.com/keys" },
  "api.mistral.ai": { name: "Mistral", page: "https://console.mistral.ai/api-keys" },
  "api.together.xyz": { name: "Together", page: "https://api.together.ai/settings/api-keys" },
  "api.x.ai": { name: "xAI", page: "https://console.x.ai" },
  "api.cohere.ai": { name: "Cohere", page: "https://dashboard.cohere.com/api-keys" },
  "generativelanguage.googleapis.com": { name: "Gemini", page: "https://aistudio.google.com/apikey" },
  "api.e2b.dev": { name: "E2B", page: "https://e2b.dev/dashboard?tab=keys" },
  "app.daytona.io": { name: "Daytona", page: "https://app.daytona.io/dashboard/keys" },
};
/** A provider by its host: its name, or the host itself when we don't know it. */
export const providerName = (host: string) => PROVIDERS[host]?.name ?? host;
export const providerPage = (host: string): string | undefined => PROVIDERS[host]?.page;
/** A provider by the name a key was stored under: "deepseek". */
export const providerNamed = (name: string) => Object.values(PROVIDERS).find((p) => p.name.toLowerCase() === name.toLowerCase());
export const keyPageOf = (e: LlmEndpoint): string | undefined => e.key_page ?? providerPage(hostOf(e));
export const endpointLabel = (e: Pick<LlmEndpoint, "kind" | "base_url">) => providerName(hostOf(e));

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9.]+/)
    .filter((x) => x.length > 1);
/**
 * The listed names closest to a wanted one: the same letters and digits first; then by shared words, a version ("4.1",
 * "v4.1", "5.2") counting double; then one containing the other when they're of similar length; ties by closer length.
 */
export function closestModels(wanted: string, listed: string[], max = 3): string[] {
  const w = squash(wanted);
  const ws = words(wanted);
  const score = (m: string) => {
    const s = squash(m);
    if (s === w) return 100;
    const ms = new Set(words(m));
    const shared = ws.filter((x) => ms.has(x)).reduce((sum, x) => sum + (/\d/.test(x) ? 2 : 1), 0);
    const similar = (s.includes(w) || w.includes(s)) && Math.min(s.length, w.length) / Math.max(s.length, w.length) >= 0.6 ? 2 : 0;
    return shared + similar;
  };
  return listed
    .map((m) => ({ m, sc: score(m), d: Math.abs(m.length - wanted.length) }))
    .filter((x) => x.sc > 0)
    .sort((a, b) => b.sc - a.sc || a.d - b.d)
    .slice(0, max)
    .map((x) => x.m);
}

const message = async (res: Response) => {
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string; message?: string };
  const m = typeof body.error === "string" ? body.error : (body.error?.message ?? body.message ?? res.statusText);
  return String(m).replace(/\.+$/, "").slice(0, 200) || "the key isn't valid";
};

export async function checkEndpoint(e: LlmEndpoint, key: string, fetchFn: typeof fetch = fetch): Promise<EndpointCheck> {
  const base = baseUrlOf(e);
  const label = endpointLabel(e);
  const auth: Record<string, string> = e.kind === "anthropic" ? { "x-api-key": key, "anthropic-version": "2023-06-01" } : { authorization: `Bearer ${key}` };
  const problems: string[] = [];

  const list = await fetchFn(`${base}/models`, { headers: auth });
  if (list.status === 401 || list.status === 403) return { refused: `${label} refused this key (${list.status}): ${await message(list)}.`, problems };
  const listed = list.ok ? (((await list.json()) as { data?: Array<{ id: string }> }).data?.map((m) => m.id) ?? []) : [];

  if (e.kind !== "openai-compatible") {
    if (!list.ok) return { refused: `${label} answered ${list.status}: ${await message(list)}.`, problems };
    for (const m of e.models) if (!listed.includes(m)) problems.push(missingModel(m, label, listed));
    return { problems };
  }

  // Some OpenAI-compatible APIs list models without checking the key (OpenRouter does), so a one-token call with each
  // model proves both: the key works, and the model exists there. It costs a fraction of a cent.
  if (!e.models.length) {
    problems.push(`open-mic.yaml lists no model for ${e.name}, so the key couldn't be tried; Claude Code adds the model the agent uses`);
    return { problems };
  }
  for (const model of e.models) {
    const res = await fetchFn(`${base}/chat/completions`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: "user", content: "Say ok." }] }),
    });
    if (res.status === 401 || res.status === 403) return { refused: `${label} refused this key (${res.status}): ${await message(res)}.`, problems };
    if (res.status === 402) problems.push(`${label} accepted the key, but the account has no credit left (402): add credit at ${label}`);
    else if (res.status === 404 || res.status === 400) problems.push(`${missingModel(model, label, listed)} (${label}: ${await message(res)})`);
    else if (!res.ok && res.status !== 429) problems.push(`${model} at ${label} answered ${res.status}: ${await message(res)}`);
  }
  return { problems };
}

function missingModel(model: string, label: string, listed: string[]): string {
  const near = closestModels(model, listed);
  return `${label} has no model "${model}"${near.length ? `; closest: ${near.join(", ")}` : ""}`;
}
