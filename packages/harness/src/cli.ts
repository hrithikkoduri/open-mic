#!/usr/bin/env node
// open-mic-harness: run on the agent computer through Runta exec.
//   open-mic-harness serve --repo <dir> --playground <name> [--socket <path>] [--fake-port 7071]   start the harness and fake service
//   open-mic-harness <health|start|send|stop> ['<json>']     one request; prints the JSON reply
//   open-mic-harness llm-proxy --config <file>               the token-counting proxy for the agent's LLM hosts
//   open-mic-harness sandboxes-done --since <ms>             delete the Runta sandboxes the agent made (sandbox: runta)
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { harnessRequest } from "./client.ts";
import { startLlmProxy, type LlmProxyOptions } from "./llm-proxy.ts";
import { DEFAULT_SOCKET, type HarnessRequest } from "./requests.ts";
import { RUNTA_API_HOST, sandboxesDone } from "./sandbox-gate.ts";
import { serve } from "./serve.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    repo: { type: "string" },
    playground: { type: "string" },
    socket: { type: "string", default: DEFAULT_SOCKET },
    "fake-port": { type: "string", default: "7071" },
    config: { type: "string" },
    since: { type: "string" },
  },
});
const [op, json] = positionals;
const socketPath = values.socket!;

if (op === "serve") {
  if (!values.repo || !values.playground) throw new Error("serve needs --repo <dir> --playground <name>");
  const harness = await serve({ repoDir: values.repo, playground: values.playground, socketPath, fakePort: Number(values["fake-port"]) });
  console.log(`harness listening on ${socketPath}; fake service on 127.0.0.1:${values["fake-port"]}`);
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => void harness.close().then(() => process.exit(0)));
} else if (op === "llm-proxy") {
  if (!values.config) throw new Error("llm-proxy needs --config <file>");
  const options = JSON.parse(readFileSync(values.config, "utf8")) as LlmProxyOptions;
  startLlmProxy(options);
  console.log(`counting proxy for ${Object.keys(options.upstream).join(", ")}; log ${options.logFile}`);
} else if (op === "sandboxes-done") {
  // Through our own proxy, like the agent's calls: it allows these ids, and Runta's gateway swaps the stub token.
  // Runta deletes a computer only when told its current revision (as its SDK does): read it, then delete.
  const api = `https://${RUNTA_API_HOST}/v2/runtimes`;
  const headers = { authorization: "Bearer stub" };
  const del = async (id: string) => {
    const now = await fetch(`${api}/${id}`, { headers });
    if (now.status === 404) return true; // the agent deleted it itself
    const revision = ((await now.json()) as { data: { revision: number } }).data.revision;
    return (await fetch(`${api}/${id}?expected_revision=${revision}`, { method: "DELETE", headers })).ok;
  };
  console.log(JSON.stringify({ ok: true, sandboxes: await sandboxesDone(Number(values.since ?? 0), del) }));
} else if (op === "health" || op === "start" || op === "send" || op === "stop" || op === "llm" || op === "asked" || op === "answer" || op === "replay" || op === "waste") {
  // "-" reads the request body from stdin, for big ones (a whole conversation for the judge).
  const body = json === "-" ? readFileSync(0, "utf8") : json;
  const request = { op, ...(body ? JSON.parse(body) : {}) } as HarnessRequest;
  const response = await harnessRequest(socketPath, request);
  console.log(JSON.stringify(response));
  process.exitCode = response.ok ? 0 : 1;
} else {
  console.error("usage: open-mic-harness serve --repo <dir> --playground <name> [--socket <path>] | open-mic-harness <health|start|send|stop> ['<json>']");
  process.exitCode = 2;
}
