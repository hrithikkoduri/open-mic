// Recorded fake-service replies: the first reply to a request in a task is saved and replayed in later
// rounds, so core pairs stay comparable (SPEC §4.2). Stored as one JSON file in the agent's repo, so the
// recordings travel with the plan and are committed with each round.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface RecordedReply {
  status: number;
  body: unknown;
}

export interface RequestKey {
  task_id: string;
  service: string;
  method: string;
  path: string;
  body: string;
}

/** Key order and whitespace in a JSON body don't make a different request. */
function canonicalBody(body: string): string {
  if (!body) return "";
  try {
    const sort = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(sort)
        : v && typeof v === "object"
          ? Object.fromEntries(
              Object.entries(v)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, x]) => [k, sort(x)]),
            )
          : v;
    return JSON.stringify(sort(JSON.parse(body)));
  } catch {
    return body;
  }
}

export const requestId = (k: RequestKey) =>
  createHash("sha256")
    .update([k.task_id, k.service, k.method.toUpperCase(), k.path, canonicalBody(k.body)].join("\n"))
    .digest("hex")
    .slice(0, 24);

export class Recordings {
  private replies: Record<string, RecordedReply>;

  constructor(private readonly file: string) {
    this.replies = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, RecordedReply>) : {};
  }

  get(key: RequestKey): RecordedReply | undefined {
    return this.replies[requestId(key)];
  }

  set(key: RequestKey, reply: RecordedReply) {
    this.replies[requestId(key)] = reply;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.replies, null, 2) + "\n");
  }
}
