// Send one request to the harness over its Unix socket.
import { createConnection } from "node:net";
import type { HarnessRequest, HarnessResponse } from "./requests.ts";

export function harnessRequest(socketPath: string, request: HarnessRequest): Promise<HarnessResponse> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    let raw = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(JSON.stringify(request) + "\n"));
    socket.on("data", (chunk: string) => (raw += chunk));
    socket.on("end", () => {
      try {
        resolve(JSON.parse(raw) as HarnessResponse);
      } catch {
        reject(new Error(`harness sent an unreadable reply: ${raw.slice(0, 200)}`));
      }
    });
    socket.on("error", reject);
  });
}
