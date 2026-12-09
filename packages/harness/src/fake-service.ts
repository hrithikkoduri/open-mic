// The fake service on the agent computer (SPEC §5.3). The agent's service URLs point here: /<service>/<path>.
// For each call: a pinned reply in the brief → a recorded reply → a new reply from the LLM (then recorded). With the
// plan's fake_service.variation above 0, that share of recorded replies is written anew instead of replayed.
// A service with no brief gets a 501. Every call is logged for the current conversation.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { ServiceBrief, ServiceCall } from "@agent-playground/core";
import type { Recordings } from "./recordings.ts";
import type { ReplyWriter } from "./reply-writer.ts";

export interface ActiveTask {
  task_id: string;
  briefs: ServiceBrief[];
  /** Per service: what is true in this task. */
  facts: Record<string, string>;
  /** The share of recorded replies to write anew (the plan's fake_service.variation); none when unset. */
  variation?: number;
}

export interface FakeServiceCall extends ServiceCall {
  provider_request_id?: string;
}

export interface FakeService {
  server: Server;
  url: string;
  /** Set the task whose briefs and facts answer calls, and clear the call log. */
  setTask(task: ActiveTask | undefined): void;
  /** Calls since the last setTask. */
  calls(): FakeServiceCall[];
  close(): Promise<void>;
}

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let body = "";
    req.setEncoding("utf8").on("data", (c: string) => (body += c));
    req.on("end", () => resolve(body));
  });

export async function startFakeService({
  port = 7071,
  host = "127.0.0.1",
  recordings,
  writeReply,
  random = Math.random,
}: {
  port?: number;
  host?: string;
  recordings: Recordings;
  writeReply: ReplyWriter;
  /** Decides which recorded replies are written anew; a test passes its own. */
  random?: () => number;
}): Promise<FakeService> {
  let task: ActiveTask | undefined;
  let log: FakeServiceCall[] = [];

  const server = createServer(async (req, res) => {
    const body = await readBody(req);
    const url = new URL(req.url ?? "/", "http://fake");
    const [, service = "", ...rest] = url.pathname.split("/");
    const path = "/" + rest.join("/") + url.search;
    const method = (req.method ?? "GET").toUpperCase();
    const brief = task?.briefs.find((b) => b.name === service);
    const send = (status: number, reply: unknown, answered_by: ServiceCall["answered_by"], provider_request_id?: string) => {
      log.push({ service, method, path, answered_by, status, at: new Date().toISOString(), ...(provider_request_id && { provider_request_id }) });
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply));
    };

    if (!task || !brief) return send(501, { error: `no brief for service "${service}"` }, "no_brief");
    const pinned = brief.pinned_replies.find((p) => p.method === method && p.path === path);
    if (pinned) return send(pinned.status, pinned.body, "pinned");
    const key = { task_id: task.task_id, service, method, path, body };
    const recorded = recordings.get(key);
    const anew = Boolean(recorded) && random() < (task.variation ?? 0);
    if (recorded && !anew) return send(recorded.status, recorded.body, "recorded");
    try {
      const written = await writeReply({ brief, facts: task.facts[service], method, path, body, ...(anew && { vary: true }) });
      recordings.set(key, { status: written.status, body: written.body });
      send(written.status, written.body, "llm", written.provider_request_id);
    } catch (err) {
      send(502, { error: `fake service could not write a reply: ${(err as Error).message}` }, "llm");
    }
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, host, resolve));
  const address = server.address();
  const boundPort = typeof address === "object" && address ? address.port : port;

  return {
    server,
    url: `http://${host}:${boundPort}`,
    setTask(next) {
      task = next;
      log = [];
    },
    calls: () => [...log],
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
