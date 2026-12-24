// open-mic.dev/api/audit
//   POST { repo }          reads the repo now. Answers a line at a time (JSON lines): { step } as it goes, then { audit } or
//                          { error }. Only this site's own page may ask: each new one costs money.
//   GET ?repo=owner/name   the saved audit as the desktop app keeps one (record.mjs), or 404. Reads nothing new.
import { toRecord } from "../audit/record.mjs";
import { AuditError } from "../audit/repo.mjs";
import { audit, savedAudit } from "../audit/service.mjs";

export const config = { maxDuration: 300 };

const json = (status, body) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const said = (err) => {
  if (err instanceof AuditError) return err.message;
  console.error(err);
  return /insufficient_quota|billing/i.test(String(err)) ? "We can't read new repos right now. Open Mic can read it on your Mac instead." : "Something broke on our side. Try again in a minute.";
};

export async function GET(request) {
  try {
    const found = await savedAudit(new URL(request.url).searchParams.get("repo"));
    return found ? json(200, toRecord(found)) : json(404, { error: "That repo hasn't been read here yet." });
  } catch (err) {
    return json(err instanceof AuditError ? 400 : 500, { error: said(err) });
  }
}

export async function POST(request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return json(403, { error: "Ask from open-mic.dev." });
  const body = await request.text();
  if (body.length > 2000) return json(413, { error: "That's too long for a link." });
  const lines = new TextEncoder();
  const stream = new ReadableStream({
    async start(out) {
      const send = (o) => {
        try {
          out.enqueue(lines.encode(`${JSON.stringify(o)}\n`));
        } catch {
          // the reader left: the audit is still finished and saved, for when they come back
        }
      };
      try {
        send({ audit: await audit(JSON.parse(body).repo, { say: (step) => send({ step }) }) });
      } catch (err) {
        send({ error: err instanceof SyntaxError ? "Paste a GitHub repo, like owner/name." : said(err) });
      }
      try {
        out.close();
      } catch {
        // already closed
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
