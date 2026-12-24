import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startProgressServer } from "./progress-server.ts";
import { writeLiveTurns, writePairRun, writeState } from "./state.ts";
import type { PairRun } from "./run-pair.ts";

const PLAN = `version: 1
goals: [{ id: g, text: Never changes the wrong booking }]
personas: [{ id: p1, name: Calm traveller, clarity: precise, expertise: familiar, patience: high, voice: plain }]
tasks:
  - { id: t1, title: Seat change, goal_ids: [g], opening: Wants seat 12C, hidden_details: [Confirmation LL0EZ6], success_criteria: [Changes LL0EZ6 only] }
seed: 1
fresh_per_round: 0
budget_usd: 2
simulator: { model: gpt-5.4-mini }
judge: { model: gpt-5.4-mini }
`;
const TOKEN = "a-secret-token-0123456789";
let close: (() => Promise<void>) | undefined;
afterEach(async () => close?.());

async function served() {
  const repo = mkdtempSync(join(tmpdir(), "open-mic-page-"));
  const pg = { repo, name: "wrong-booking" };
  mkdirSync(join(repo, ".open-mic", pg.name), { recursive: true });
  writeFileSync(join(repo, ".open-mic", pg.name, "plan.yaml"), PLAN);
  const server = await startProgressServer({ playground: pg, token: TOKEN, port: 0, host: "127.0.0.1" });
  close = server.close;
  const get = (path: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${server.port}${path}`, { headers });
  return { pg, get };
}

describe("progress page server", () => {
  it("refuses every route without the token", async () => {
    const { get } = await served();
    for (const path of ["/", "/api/state", "/api/watch", "/report.pdf", "/api/state?t=wrong-token-0123456789", "/api/pair?round=1&task=t1&persona=p1"]) expect((await get(path)).status).toBe(401);
  });

  it("serves the page with the token and sets a cookie that then works alone", async () => {
    const { get } = await served();
    const page = await get(`/?t=${TOKEN}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("<title>Open Mic</title>");
    const cookie = page.headers.get("set-cookie")!.split(";")[0];
    expect(cookie).toBe(`open_mic_t=${TOKEN}`);
    expect((await get("/api/state", { cookie })).status).toBe(200);
  });

  it("has no report to download before a test has finished", async () => {
    const { get } = await served();
    expect((await get(`/report.pdf?t=${TOKEN}`)).status).toBe(404);
  });

  it("gives the plan as written, what the judge checks, stop rules and state", async () => {
    const { get } = await served();
    const data = await (await get(`/api/state?t=${TOKEN}`)).json();
    expect(data).toMatchObject({
      playground: "wrong-booking",
      branch: "open-mic/wrong-booking",
      tasks: [{ id: "t1", hidden_details: ["Confirmation LL0EZ6"], success_criteria: ["Changes LL0EZ6 only"] }],
      stop_rules: { target_pass_rate: 0.9, budget_usd: 2 },
      state: { status: "ready", rounds: [] },
    });
  });

  it("shows a pair's conversation live while it runs, then the finished run", async () => {
    const { pg, get } = await served();
    writeState(pg, { playground_id: pg.name, status: "running", budget: { limit_usd: 2, spent_usd: 0, warned: false }, rounds: [] });
    const at = "2026-12-08T06:00:00.000Z";
    writeLiveTurns(pg, 1, "t1", "p1", [{ role: "user", text: "Move me to 12C", at }]);
    const pair = `/api/pair?round=1&task=t1&persona=p1&t=${TOKEN}`;
    expect(await (await get(pair)).json()).toEqual({ live: true, run: { turns: [{ role: "user", text: "Move me to 12C", at }] } });
    writePairRun(pg, 1, { pair: { task_id: "t1", persona_id: "p1", kind: "core" }, turns: [], verdict: { pass: true, reason: "ok", evidence: [] } } as unknown as PairRun);
    expect(await (await get(pair)).json()).toMatchObject({ live: false, run: { verdict: { pass: true } } });
  });

  it("gives the watch page the whole run, live turns included, and 'not modified' until something changes", async () => {
    const { pg, get } = await served();
    const at = "2026-12-08T06:00:00.000Z";
    writeState(pg, {
      playground_id: pg.name,
      status: "running",
      budget: { limit_usd: 2, spent_usd: 0.1, warned: false },
      rounds: [{ n: 1, status: "running", started_at: at, usd: 0, pairs: [{ task_id: "t1", persona_id: "p1", kind: "core", status: "running" }] }],
    });
    writeLiveTurns(pg, 1, "t1", "p1", [{ role: "user", text: "Move me to 12C", at }]);
    const watch = `/api/watch?t=${TOKEN}`;
    const first = await get(watch);
    const run = await first.json();
    expect(run).toMatchObject({
      playground: "wrong-booking",
      target: 0.9,
      budget: { limit_usd: 2, spent_usd: 0.1 },
      tasks: [{ id: "t1", title: "Seat change" }],
      rounds: [{ n: 1, status: "running", pairs: [{ status: "running", turns: [{ role: "user", text: "Move me to 12C" }] }] }],
      commits: [],
    });
    expect(run.recorded).toBeUndefined();
    expect(JSON.stringify(run)).not.toContain("Confirmation LL0EZ6"); // what the simulated user keeps hidden stays off the page
    const etag = first.headers.get("etag")!;
    expect((await get(watch, { "if-none-match": etag })).status).toBe(304);
    writeLiveTurns(pg, 1, "t1", "p1", [
      { role: "user", text: "Move me to 12C", at },
      { role: "agent", text: "Which booking?", at },
    ]);
    const next = await get(watch, { "if-none-match": etag });
    expect(next.status).toBe(200);
    expect((await next.json()).rounds[0].pairs[0].turns).toHaveLength(2);
  });

  it("refuses pair names that could leave the state folder", async () => {
    const { get } = await served();
    expect((await get(`/api/pair?round=1&task=..%2F..%2Fplan&persona=p1&t=${TOKEN}`)).status).toBe(400);
  });
});
