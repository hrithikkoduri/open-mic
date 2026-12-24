// The progress page server (SPEC §5.6): runs on the playground computer, on the port Runta makes public, so every
// request needs the secret token from the link (?t=…, then a cookie). It reads the plan and state files on each
// request, so it always shows what the runner and Claude Code last wrote.
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";
import { playedBy, playgroundBranch, readActivity, readMove, samplePairs, type PlaygroundRef } from "@open-mic/core";
import { readPlan } from "@open-mic/runta";
import { PROGRESS_PAGE } from "./progress-page.ts";
import { livePath, pairPath, readState } from "./state.ts";
import { whyStop } from "./stop-rules.ts";
import { pdfName, reportPdf } from "./report-pdf.ts";
import { watchRun } from "./watch-data.ts";

/** Everything the page shows except conversations: the plan as written (what the judge checks) and the rounds. */
export function progressData(pg: PlaygroundRef) {
  const plan = readPlan(pg);
  const state = readState(pg, plan);
  const { core, fresh } = samplePairs(plan, 1);
  return {
    playground: pg.name,
    branch: playgroundBranch(pg.name),
    goals: plan.goals,
    tasks: plan.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      goal_ids: t.goal_ids,
      opening: t.opening,
      hidden_details: t.hidden_details,
      follow_ups: t.follow_ups,
      success_criteria: t.success_criteria,
    })),
    personas: plan.personas,
    services: plan.services.map((s) => ({ name: s.name })),
    fake_service: plan.fake_service,
    played: playedBy(plan),
    pairs_per_round: { core: core.length, fresh: fresh.length },
    stop_rules: { target_pass_rate: plan.target_pass_rate, max_rounds: plan.max_rounds, budget_usd: plan.budget_usd },
    state,
    stop: whyStop(state, plan),
    /** What Claude Code is doing now and why (show_status), for the panel and the page. */
    activity: readActivity(pg.repo),
    /** A move Claude Code says is the user's (show_move). */
    move: readMove(pg.repo),
  };
}

/** One pair's conversation: the finished run, or the turns so far while it runs. */
export function pairData(pg: PlaygroundRef, round: number, taskId: string, personaId: string) {
  const done = pairPath(pg, round, taskId, personaId);
  if (existsSync(done)) return { live: false, run: JSON.parse(readFileSync(done, "utf8")) };
  const live = livePath(pg, round, taskId, personaId);
  return { live: true, run: existsSync(live) ? JSON.parse(readFileSync(live, "utf8")) : { turns: [] } };
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieToken = (req: IncomingMessage) => /(?:^|;\s*)open_mic_t=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];

const SAFE = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };

function send(res: ServerResponse, status: number, type: string, body: string, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": type, ...SAFE, ...headers });
  res.end(body);
}

/** A large body (the page, the whole run), compressed when the browser takes it. */
function sendLarge(req: IncomingMessage, res: ServerResponse, type: string, body: string, headers: Record<string, string> = {}) {
  if (!/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return send(res, 200, type, body, headers);
  res.writeHead(200, { "content-type": type, "content-encoding": "gzip", vary: "accept-encoding", ...SAFE, ...headers });
  res.end(gzipSync(body));
}

/**
 * The whole run for the watch page. The page asks every couple of seconds, so the reply carries a fingerprint of its
 * content (ETag): while nothing has changed the page gets a short "not modified" instead of the run again.
 */
function sendWatch(req: IncomingMessage, res: ServerResponse, playground: PlaygroundRef) {
  const body = JSON.stringify(watchRun(playground));
  const etag = `"${createHash("sha1").update(body).digest("base64url")}"`;
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { etag, ...SAFE });
    return res.end();
  }
  return sendLarge(req, res, "application/json", body, { etag });
}

export function startProgressServer({ playground, token, port, host = "0.0.0.0" }: { playground: PlaygroundRef; token: string; port: number; host?: string }) {
  if (token.length < 16) throw new Error("the progress page token must be at least 16 characters");
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://page");
    const given = url.searchParams.get("t") ?? cookieToken(req) ?? "";
    if (!same(given, token)) return send(res, 401, "text/plain; charset=utf-8", "This page needs the link with its token. Run `open-mic link` to get it.");
    try {
      if (url.pathname === "/") return sendLarge(req, res, "text/html; charset=utf-8", PROGRESS_PAGE(), { "set-cookie": `open_mic_t=${token}; HttpOnly; Secure; SameSite=Strict; Path=/` });
      if (url.pathname === "/api/watch") return sendWatch(req, res, playground);
      if (url.pathname === "/report.pdf") {
        const run = watchRun(playground, undefined, null);
        return void reportPdf(run).then(
          (pdf) => {
            if (!pdf) return send(res, 404, "text/plain; charset=utf-8", "no test has finished yet");
            res.writeHead(200, { "content-type": "application/pdf", "content-disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(pdfName(run))}`, ...SAFE });
            res.end(pdf);
          },
          (err: Error) => send(res, 500, "application/json", JSON.stringify({ error: err.message })),
        );
      }
      if (url.pathname === "/api/state") return send(res, 200, "application/json", JSON.stringify(progressData(playground)));
      if (url.pathname === "/api/pair") {
        const round = Number(url.searchParams.get("round"));
        const task = url.searchParams.get("task") ?? "";
        const persona = url.searchParams.get("persona") ?? "";
        if (!Number.isInteger(round) || !/^[\w-]+$/.test(task) || !/^[\w-]+$/.test(persona))
          return send(res, 400, "application/json", JSON.stringify({ error: "round, task and persona are required" }));
        return send(res, 200, "application/json", JSON.stringify(pairData(playground, round, task, persona)));
      }
      return send(res, 404, "text/plain; charset=utf-8", "not found");
    } catch (err) {
      return send(res, 500, "application/json", JSON.stringify({ error: (err as Error).message }));
    }
  });
  return new Promise<{ port: number; close: () => Promise<void> }>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      resolve({ port: typeof address === "object" && address ? address.port : port, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}
