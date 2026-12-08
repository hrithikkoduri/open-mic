import { describe, expect, it } from "vitest";
import { runtaRest } from "./rest.ts";

function fakeFetch(responses: Array<{ status: number; body: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift()!;
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("runtaRest", () => {
  it("sends the bearer token and parses JSON", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { data: [] } }]);
    const { api } = runtaRest({ token: "t0k", endpoint: "https://x.test", fetch: fn });
    expect(await api("GET", "/v2/runtimes")).toEqual({ data: [] });
    expect(calls[0].url).toBe("https://x.test/v2/runtimes");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer t0k");
  });

  it("throws with status and body on an error response", async () => {
    const { fn } = fakeFetch([{ status: 422, body: { error: "bad template" } }]);
    const { api } = runtaRest({ token: "t", fetch: fn });
    await expect(api("PATCH", "/v2/runtimes/r1", {})).rejects.toThrow(/422.*bad template/);
  });

  it("patchRuntime reads the revision first and sends it as expected_revision", async () => {
    const { fn, calls } = fakeFetch([
      { status: 200, body: { data: { revision: 7 } } },
      { status: 200, body: { data: { revision: 8 } } },
    ]);
    const { patchRuntime } = runtaRest({ token: "t", endpoint: "https://x.test", fetch: fn });
    await patchRuntime("r1", { egress_policy: { mode: "allowlist" } });
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual(["GET https://x.test/v2/runtimes/r1", "PATCH https://x.test/v2/runtimes/r1?expected_revision=7"]);
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ egress_policy: { mode: "allowlist" } });
  });

  it("lists events across pages with the documented page_size and filters", async () => {
    const { fn, calls } = fakeFetch([
      { status: 200, body: { data: { events: [{ id: "e1" }, { id: "e2" }], next_page_token: "p2" } } },
      { status: 200, body: { data: { events: [{ id: "e3" }], next_page_token: null } } },
    ]);
    const { listEvents } = runtaRest({ token: "t", endpoint: "https://x.test", fetch: fn });
    expect((await listEvents({ runtime_id: "rt1", kind: "llm_usage" })).map((e) => e.id)).toEqual(["e1", "e2", "e3"]);
    expect(calls[0].url).toBe("https://x.test/v2/events?page_size=100&runtime_id=rt1&kind=llm_usage");
    expect(calls[1].url).toContain("page_token=p2");
  });
});
