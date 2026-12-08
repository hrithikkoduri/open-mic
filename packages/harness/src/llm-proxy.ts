// The counting proxy on the agent computer: /etc/hosts sends the agent's LLM hosts here, whatever SDK or base
// URL the agent uses. It answers TLS with our own certificate (trusted on the agent computer), forwards each
// request to the real host (still through Runta's gateway and key swap), streams the reply back unchanged, and
// appends one line per call with OpenAI's or Anthropic's own token counts to a JSON Lines file.
import { appendFileSync, readFileSync } from "node:fs";
import { request as httpsRequest } from "node:https";
import { createServer, type ServerOptions } from "node:https";
import { createSecureContext } from "node:tls";
import { apiFor, readUsage, type CountedCall } from "./llm-usage.ts";

export interface LlmProxyOptions {
  /** Host → real IP addresses, resolved before /etc/hosts points the host at this proxy. */
  upstream: Record<string, string[]>;
  /** Host → [certificate PEM path, key PEM path], signed by our certificate authority. */
  certs: Record<string, [string, string]>;
  logFile: string;
  port?: number;
  /** IPv4 by default: Runta computers have no IPv6 (listening on "::" fails with EAFNOSUPPORT). */
  listenHost?: string;
}

export function startLlmProxy({ upstream, certs, logFile, port = 443, listenHost = "0.0.0.0" }: LlmProxyOptions) {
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
      res.writeHead(502).end(`agent-playground proxy: no upstream for ${host}`);
      return;
    }
    const path = req.url ?? "/";
    const api = apiFor(host, path);
    // Ask for an uncompressed reply so the token counts can be read; the agent still gets the same content.
    const headers = { ...req.headers, "accept-encoding": "identity" };
    const upstreamReq = httpsRequest({ host: ips[0], servername: host, port: 443, method: req.method, path, headers }, (upRes) => {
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
      });
    });
    upstreamReq.on("error", (err) => {
      if (!res.headersSent) res.writeHead(502);
      res.end(`agent-playground proxy: ${err.message}`);
      appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), host, path, api, status: 502, note: `upstream error: ${err.message}` }) + "\n");
    });
    req.pipe(upstreamReq);
  });
  server.listen(port, listenHost);
  return server;
}
