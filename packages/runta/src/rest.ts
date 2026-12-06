// Thin REST client for the Runta API features the TS SDK 0.2.0 doesn't wrap
// (events, egress and secret rules via PATCH; FRICTION #7, #9).
export type RuntaRest = ReturnType<typeof runtaRest>;

export interface RuntaRestOptions {
  token: string;
  endpoint?: string;
  fetch?: typeof fetch;
}

export function runtaRest({ token, endpoint = "https://api.runta.com", fetch: fetchFn = fetch }: RuntaRestOptions) {
  async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetchFn(endpoint + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** PATCH a runtime. The API requires the current revision (optimistic concurrency), so read it first. */
  async function patchRuntime<T>(id: string, body: unknown): Promise<T> {
    const { data } = await api<{ data: { revision: number } }>("GET", `/v2/runtimes/${id}`);
    return api<T>("PATCH", `/v2/runtimes/${id}?expected_revision=${data.revision}`, body);
  }

  return { api, patchRuntime };
}
