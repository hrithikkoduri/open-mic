// An audit made on open-mic.dev, brought to the agent's folder here. Asked for by the repo's name on GitHub, and only when the
// repo is public: a private one's name never leaves this computer.
import { readAudit, saveWebsiteAudit, WebsiteAudit } from "@open-mic/core";

const SITE = process.env.OPEN_MIC_SITE ?? "https://open-mic.dev";
const WITHIN_MS = 8000;

export type Brought = "brought" | "none" | "unreachable";
type Fetch = typeof fetch;

/** Anyone can see it on GitHub. Asked without a sign-in; no clear yes means no. */
async function isPublic(slug: string, fetchFn: Fetch): Promise<boolean> {
  return fetchFn(`https://api.github.com/repos/${slug}`, { headers: { "user-agent": "open-mic" }, signal: AbortSignal.timeout(WITHIN_MS) }).then(
    async (r) => r.ok && ((await r.json()) as { private?: boolean }).private === false,
    () => false,
  );
}

/**
 * The audit in the shape this app knows. The site is updated more often than the app, so what it added since is left out;
 * anything missing or of the wrong kind is still refused.
 */
function parsed(json: unknown): WebsiteAudit {
  const first = WebsiteAudit.safeParse(json);
  if (first.success) return first.data;
  for (const issue of first.error.issues) {
    if (issue.code !== "unrecognized_keys") throw first.error;
    const holder = issue.path.reduce((at, key) => (at as Record<PropertyKey, unknown>)[key], json) as Record<string, unknown>;
    for (const key of issue.keys) delete holder[key];
  }
  return WebsiteAudit.parse(json);
}

/** `known`: the user came from its audit on the website, so the repo is known to be public there. */
export async function bringWebsiteAudit(folder: string, slug: string, { known = false, fetchFn = fetch }: { known?: boolean; fetchFn?: Fetch } = {}): Promise<Brought> {
  if (!known && !(await isPublic(slug, fetchFn))) return "none";
  try {
    const res = await fetchFn(`${SITE}/api/audit?repo=${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(WITHIN_MS) });
    if (res.status === 404) return "none";
    if (!res.ok) return "unreachable";
    // What the network says is checked like any other input, and must be about the repo that was asked for.
    const site = parsed(await res.json());
    if (site.repo.slug.toLowerCase() !== slug.toLowerCase()) return "none";
    const had = readAudit(folder)?.findings.length ?? 0;
    return saveWebsiteAudit(folder, site).findings.length > had || !had ? "brought" : "none";
  } catch {
    return "unreachable";
  }
}
