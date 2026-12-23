// The counting proxy's sandbox gate end to end on this machine: a fake "Runta API" over TLS, the proxy in front of it,
// and requests as the agent's SDK would send them.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startLlmProxy } from "./llm-proxy.ts";
import { readSandboxLines } from "./sandbox-gate.ts";

const dir = mkdtempSync(join(tmpdir(), "open-mic-sbxproxy-"));
const pem = (n: string) => join(dir, n);
let proxyPort = 0;
const seen: Array<{ method: string; url: string; body: string }> = [];
let closers: Array<() => void> = [];

function send(method: string, path: string, body?: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: proxyPort, method, path, servername: "api.runta.com", headers: { host: "api.runta.com", "content-type": "application/json" }, rejectUnauthorized: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

beforeAll(async () => {
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=api.runta.com", "-keyout", pem("k.pem"), "-out", pem("c.pem")], { stdio: "ignore" });
  const upstream = createServer({ key: readFileSync(pem("k.pem")), cert: readFileSync(pem("c.pem")) }, (req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", body: Buffer.concat(chunks).toString() });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: { id: req.method === "POST" ? "rt-new" : "ok" } }));
    });
  });
  await new Promise<void>((r) => upstream.listen(0, "::1", r));
  const upPort = (upstream.address() as { port: number }).port;
  // ::1, not 127.x: the proxy never forwards to an IPv4 loopback (that is how it spots pointing at itself).
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const proxy = startLlmProxy({ upstream: { "api.runta.com": ["::1"] }, certs: { "api.runta.com": [pem("c.pem"), pem("k.pem")] }, logFile: pem("log.jsonl"), sandboxesFile: pem("sbx.jsonl"), port: 0, listenHost: "127.0.0.1", upstreamPort: upPort });
  await new Promise((r) => proxy.once("listening", r));
  proxyPort = (proxy.address() as { port: number }).port;
  closers = [() => upstream.close(), () => proxy.close()];
});
afterAll(() => {
  for (const c of closers) c();
  delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
});

describe("the counting proxy in front of Runta's API", () => {
  it("refuses the user's computer list, and anything not made by the agent", async () => {
    expect((await send("GET", "/v2/runtimes")).status).toBe(403);
    expect((await send("DELETE", "/v2/runtimes/rt-users-own")).status).toBe(403);
    expect(seen).toEqual([]);
  });

  it("makes a create network-locked, records the new computer, then lets calls to it through", async () => {
    const made = await send("POST", "/v2/runtimes", JSON.stringify({ name: "py", egress_policy: { mode: "denylist", denied_hosts: [] } }));
    expect(made.status).toBe(200);
    expect(JSON.parse(seen[0].body)).toEqual({ name: "open-mic-sandbox-py", egress_policy: { mode: "allowlist", allowed_hosts: [] } });
    expect(readSandboxLines(pem("sbx.jsonl")).map((l) => l.id)).toEqual(["rt-new"]);
    expect((await send("GET", "/v2/runtimes/rt-new")).status).toBe(200);
  });
});
