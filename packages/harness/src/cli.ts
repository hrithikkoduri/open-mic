#!/usr/bin/env node
// apl-harness: run on the agent computer through Runta exec.
//   apl-harness serve --repo <dir> [--socket <path>] [--fake-port 7071]   start the harness and fake service
//   apl-harness <health|start|send|stop> ['<json>']     one request; prints the JSON reply
import { parseArgs } from "node:util";
import { harnessRequest } from "./client.ts";
import { DEFAULT_SOCKET, type HarnessRequest } from "./requests.ts";
import { serve } from "./serve.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { repo: { type: "string" }, socket: { type: "string", default: DEFAULT_SOCKET }, "fake-port": { type: "string", default: "7071" } },
});
const [op, json] = positionals;
const socketPath = values.socket!;

if (op === "serve") {
  if (!values.repo) throw new Error("serve needs --repo <dir>");
  const harness = await serve({ repoDir: values.repo, socketPath, fakePort: Number(values["fake-port"]) });
  console.log(`harness listening on ${socketPath}; fake service on 127.0.0.1:${values["fake-port"]}`);
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => void harness.close().then(() => process.exit(0)));
} else if (op === "health" || op === "start" || op === "send" || op === "stop") {
  const request = { op, ...(json ? JSON.parse(json) : {}) } as HarnessRequest;
  const response = await harnessRequest(socketPath, request);
  console.log(JSON.stringify(response));
  process.exitCode = response.ok ? 0 : 1;
} else {
  console.error("usage: apl-harness serve --repo <dir> [--socket <path>] | apl-harness <health|start|send|stop> ['<json>']");
  process.exitCode = 2;
}
