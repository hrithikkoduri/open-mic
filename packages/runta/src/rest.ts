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

  /**
   * Every event matching the filters, across pages. The documented page size is `page_size` (max 100);
   * an unknown `limit` is silently ignored and leaves the default of 50 per page.
   */
  async function listEvents<E = Record<string, unknown>>(filters: { runtime_id?: string; kind?: string } = {}, maxPages = 50): Promise<E[]> {
    const events: E[] = [];
    let token: string | null | undefined;
    for (let page = 0; page < maxPages; page++) {
      const q = new URLSearchParams({ page_size: "100", ...filters, ...(token ? { page_token: token } : {}) });
      const res = await api<{ data: { events: E[]; next_page_token?: string | null } }>("GET", `/v2/events?${q}`);
      events.push(...res.data.events);
      token = res.data.next_page_token;
      if (!token) break;
    }
    return events;
  }

  return { api, patchRuntime, listEvents };
}
