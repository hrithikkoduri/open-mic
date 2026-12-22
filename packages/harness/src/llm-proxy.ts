// The counting proxy on the agent computer: /etc/hosts sends the agent's LLM hosts here, whatever SDK or base
// URL the agent uses. It answers TLS with our own certificate (trusted on the agent computer), forwards each
// request to the real host (still through Runta's gateway and key swap), streams the reply back unchanged, and
// appends one line per call with OpenAI's or Anthropic's own token counts to a JSON Lines file. It also keeps each
// successful LLM request (body and the headers that shape it, never the key) so the token-saving check can send the
// very same requests again (replay.ts).
import { appendFileSync, readFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { createServer, type ServerOptions } from "node:https";
import { connect as tlsConnect, createSecureContext } from "node:tls";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { apiFor, readUsage, type CountedCall } from "./llm-usage.ts";
import { gate, liveSandboxes, lockCreate, madeId, readSandboxLines, recordSandbox, RUNTA_API_HOST } from "./sandbox-gate.ts";

/** Where the proxy keeps the requests it forwarded, for replay. On the agent computer only. */
export const LLM_REQUESTS_FILE = "/var/log/open-mic-llm-requests.jsonl";

/** Headers that change what a request means; auth headers are left out (the key is "stub" anyway). */
const KEPT_HEADERS = ["content-type", "anthropic-version", "anthropic-beta", "openai-beta"];

export interface SavedRequest {
  id: string;
  at: string;
  host: string;
  path: string;
  api: string;
  headers: Record<string, string>;
  body: string;
}

export interface LlmProxyOptions {
  /** Host → real IP addresses, resolved before /etc/hosts points the host at this proxy. */
  upstream: Record<string, string[]>;
  /** Host → [certificate PEM path, key PEM path], signed by our certificate authority. */
  certs: Record<string, [string, string]>;
  logFile: string;
  /** Keep each successful LLM request here, for replay. */
  requestsFile?: string;
  /** sandbox: runta: gate what the agent may do on api.runta.com, and record the sandboxes it makes (sandbox-gate.ts). */
  sandboxesFile?: string;
  port?: number;
  /** IPv4 by default: Runta computers have no IPv6 (listening on "::" fails with EAFNOSUPPORT). */
  listenHost?: string;
  /** The real hosts' port: 443, except in tests. */
  upstreamPort?: number;
}

export function startLlmProxy({ upstream, certs, logFile, requestsFile, sandboxesFile, port = 443, listenHost = "0.0.0.0", upstreamPort = 443 }: LlmProxyOptions) {
  const contexts = new Map(Object.entries(certs).map(([host, [cert, key]]) => [host, createSecureContext({ cert: readFileSync(cert), key: readFileSync(key) })]));
  const first = Object.values(certs)[0];
  const options: ServerOptions = {
    cert: readFileSync(first[0]),
    key: readFileSync(first[1]),
    SNICallback: (servername, cb) => cb(null, contexts.get(servername)),
  };

  const server = createServer(options, (req, res) => {
    const host = (req.headers.host ?? "").split(":")[0];
    const ips = upstream[host];
    if (!ips?.length) {
      res.writeHead(502).end(`open-mic proxy: no upstream for ${host}`);
      return;
    }
    if (ips[0].startsWith("127.")) {
      // Never forward to ourselves: that only fails with a certificate error that says nothing about the cause.
      res.writeHead(502).end(`open-mic proxy: the address saved for ${host} is this computer's own, so the call can't leave. Run setup_agent_computer again.`);
      return;
    }
    const path = req.url ?? "/";
    let rewrite: ((body: string) => string) | undefined;
    if (host === RUNTA_API_HOST && sandboxesFile) {
      const decision = gate(req.method ?? "GET", path, new Set(liveSandboxes(readSandboxLines(sandboxesFile)).keys()));
      if (decision.kind === "refuse") {
        res.writeHead(403, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "open_mic_refused", message: decision.why } }));
        return;
      }
      if (decision.kind === "create") rewrite = lockCreate;
    }
    const api = apiFor(host, path);
    // Ask for an uncompressed reply so the token counts can be read; the agent still gets the same content.
    const headers = { ...req.headers, "accept-encoding": "identity" };
    const sent: Buffer[] = [];
    req.on("data", (c: Buffer) => sent.push(c));
    const upstreamReq = httpsRequest({ host: ips[0], servername: host, port: upstreamPort, method: req.method, path, headers }, (upRes) => {
      res.writeHead(upRes.statusCode ?? 502, upRes.headers);
      const chunks: Buffer[] = [];
      upRes.on("data", (c: Buffer) => {
        chunks.push(c);
        res.write(c);
      });
      upRes.on("end", () => {
        res.end();
        const status = upRes.statusCode ?? 0;
        const call: CountedCall = { at: new Date().toISOString(), host, path, api, status, provider_request_id: (upRes.headers["x-request-id"] ?? upRes.headers["request-id"]) as string | undefined };
        if (api !== "other") {
          const { usage, model } = readUsage(api, String(upRes.headers["content-type"] ?? ""), Buffer.concat(chunks).toString("utf8"));
          Object.assign(call, model && { model }, usage ? { usage } : { note: status >= 400 ? "error reply" : "no usage in reply" });
        }
        appendFileSync(logFile, JSON.stringify(call) + "\n");
        if (rewrite && sandboxesFile && status < 300) {
          const id = madeId(Buffer.concat(chunks).toString("utf8"));
          if (id) recordSandbox({ id, name: JSON.parse(Buffer.concat(sent).toString("utf8") || "{}").name, made_at: call.at }, sandboxesFile);
        }
        if (requestsFile && api !== "other" && status < 300 && call.provider_request_id) {
          const kept = Object.fromEntries(KEPT_HEADERS.flatMap((h) => (typeof req.headers[h] === "string" ? [[h, req.headers[h] as string]] : [])));
          const saved: SavedRequest = { id: call.provider_request_id, at: call.at, host, path, api, headers: kept, body: Buffer.concat(sent).toString("utf8") };
          appendFileSync(requestsFile, JSON.stringify(saved) + "\n");
        }
      });
    });
    upstreamReq.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502);
      res.end(`open-mic proxy: ${err.message}`);
      appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), host, path, api, status: 502, note: `upstream error: ${err.message}` }) + "\n");
    });
    if (!rewrite) return void req.pipe(upstreamReq);
    // A sandbox create: the whole body first, then sent on network-locked (sandbox-gate.ts lockCreate).
    req.on("end", () => {
      const body = rewrite(Buffer.concat(sent).toString("utf8"));
      sent.splice(0, sent.length, Buffer.from(body));
      upstreamReq.setHeader("content-length", Buffer.byteLength(body));
      upstreamReq.end(body);
    });
  });
  // WebSockets (Runta's exec stream, realtime LLM APIs): gated like any request, then tunnelled as they are.
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const host = (req.headers.host ?? "").split(":")[0];
    const ips = upstream[host];
    if (!ips?.length || ips[0].startsWith("127.")) return void socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    if (host === RUNTA_API_HOST && sandboxesFile) {
      const decision = gate(req.method ?? "GET", req.url ?? "/", new Set(liveSandboxes(readSandboxLines(sandboxesFile)).keys()));
      if (decision.kind !== "pass") return void socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    }
    const up = tlsConnect({ host: ips[0], servername: host, port: upstreamPort }, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries(req.headers).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `${k}: ${x}`)), "", ""];
      up.write(lines.join("\r\n"));
      if (head.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });
  server.listen(port, listenHost);
  return server;
}
