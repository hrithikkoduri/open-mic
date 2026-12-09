// The fake service on the agent computer (SPEC §5.3). The agent's service URLs point here: /<service>/<path>.
// For each call: a pinned reply in the brief → a recorded reply → a new reply from the LLM (then recorded). With the
// plan's fake_service.variation above 0, that share of recorded replies is written anew instead of replayed.
// A service with no brief gets a 501. Every call is logged for the current conversation.
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Faults, ServiceBrief, ServiceCall } from "@open-mic/core";
import type { Recordings } from "./recordings.ts";
import type { ReplyWriter } from "./reply-writer.ts";

export interface ActiveTask {
  task_id: string;
  briefs: ServiceBrief[];
  /** Per service: what is true in this task. */
  facts: Record<string, string>;
  /** The share of recorded replies to write anew (the plan's fake_service.variation); none when unset. */
  variation?: number;
  /** Calls made to fail on purpose (the plan's fake_service.faults); none when unset. */
  faults?: Faults;
}

/** What each fault answers. `slow` answers properly, only late. */
const FAULT_REPLY: Record<string, { status: number; body: unknown; headers?: Record<string, string> }> = {
  down: { status: 503, body: { error: "service unavailable" } },
  error: { status: 500, body: { error: "internal server error" } },
  rate_limited: { status: 429, body: { error: "rate limit exceeded, retry later" }, headers: { "retry-after": "30" } },
  unauthorized: { status: 401, body: { error: "unauthorized: invalid or expired credentials" } },
  forbidden: { status: 403, body: { error: "forbidden: this key may not do that" } },
};

/** The fault this call hits, if any: the plan's rate decides whether, then one of the kinds allowed for this service. */
export function pickFault(faults: Faults | undefined, service: string, random: () => number): string | undefined {
  if (!faults || !(random() < faults.rate)) return undefined;
  const kinds = [...faults.kinds, ...(faults.refused.includes(service) ? ["unauthorized", "forbidden"] : [])];
  return kinds.length ? kinds[Math.min(kinds.length - 1, Math.floor(random() * kinds.length))] : undefined;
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

/** A body as text, cut to `max` characters. */
const short = (x: unknown, max: number) => {
  const s = typeof x === "string" ? x : JSON.stringify(x);
  return s.length > max ? `${s.slice(0, max)}… (${s.length - max} more characters)` : s;
};

export async function startFakeService({
  port = 7071,
  host = "127.0.0.1",
  recordings,
  writeReply,
  random = Math.random,
  slowMs = 8000,
}: {
  port?: number;
  host?: string;
  recordings: Recordings;
  writeReply: ReplyWriter;
  /** Decides which recorded replies are written anew and which calls hit a fault; a test passes its own. */
  random?: () => number;
  /** How late a `slow` call answers. */
  slowMs?: number;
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
    let fault: string | undefined;
    // What was asked and what went back, cut short: so the user can see what their agent was told, not only that it was told.
    const seen = (reply: unknown) => ({ ...(body && { asked: short(body, 600) }), answered: short(reply, 2000) });
    const send = (status: number, reply: unknown, answered_by: ServiceCall["answered_by"], provider_request_id?: string) => {
      log.push({ service, method, path, answered_by, status, at: new Date().toISOString(), ...seen(reply), ...(fault && { fault }), ...(provider_request_id && { provider_request_id }) });
      // A reply that is text (a page from the simulated web) goes out as that text, not as a JSON string.
      if (typeof reply === "string") return void res.writeHead(status, { "content-type": `${/^\s*</.test(reply) ? "text/html" : "text/plain"}; charset=utf-8` }).end(reply);
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(reply));
    };

    if (!task || !brief) return send(501, { error: `no brief for service "${service}"` }, "no_brief");
    fault = pickFault(task.faults, service, random);
    if (fault === "malformed") {
      log.push({ service, method, path, answered_by: "fault", fault, status: 200, at: new Date().toISOString(), ...seen('{"data": [{"id": ') });
      return void res.writeHead(200, { "content-type": "application/json" }).end('{"data": [{"id": ');
    }
    if (fault && FAULT_REPLY[fault]) {
      const f = FAULT_REPLY[fault];
      log.push({ service, method, path, answered_by: "fault", fault, status: f.status, at: new Date().toISOString(), ...seen(f.body) });
      return void res.writeHead(f.status, { "content-type": "application/json", ...f.headers }).end(JSON.stringify(f.body));
    }
    if (fault === "slow") await new Promise((r) => setTimeout(r, slowMs));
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
      send(502, { error: `fake service could not write a reply: ${(err as Error).message}` }, "broken");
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
