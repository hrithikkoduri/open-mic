// Builds open-mic.dev into dist/: plain HTML, one stylesheet, a few lines of script. No framework.
// One page has a 3D stage (src/why), bundled with three.js.
//   node build.mjs           build
//   node build.mjs --serve   serve dist/ on http://localhost:4321, rebuilding when a page is asked for
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "dist");

async function build({ clean = true } = {}) {
  // Pages are plain modules; a fresh import each time picks up edits while serving.
  const fresh = (file) => import(`${join(here, "src", file)}?${Date.now()}`);
  const { first } = await fresh("first.mjs");
  const { favicon } = await fresh("brand.mjs");
  const { demo } = await fresh("demo.mjs");
  const docs = (await fresh("docs.mjs")).docsPages();
  const stories = (await fresh("stories.mjs")).storyPages();
  const why = (await fresh("why.mjs")).whyPage();

  if (clean) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(here, "public"), out, { recursive: true });
  const write = (path, html) => {
    const file = join(out, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  };
  write("index.html", first());
  write("favicon.svg", favicon());
  write("demo/index.html", demo());
  for (const { path, html } of [...docs, ...stories, why]) write(path, html);
  // The one page with a 3D stage: three.js and the stage, in one file.
  await bundle({ entryPoints: [join(here, "src/why/main.js")], outfile: join(out, "why.js"), bundle: true, minify: true, format: "esm", target: "es2022", legalComments: "none" });
  return 3 + docs.length + stories.length;
}

/** The site's one function (api/audit.mjs), called as Vercel calls it. */
async function api(req, res) {
  const handlers = await import(join(here, "api", "audit.mjs"));
  const body = req.method === "POST" ? Readable.toWeb(req) : undefined;
  const answer = await handlers[req.method]?.(new Request(new URL(req.url, `http://${req.headers.host}`), { method: req.method, headers: req.headers, body, duplex: "half" }));
  if (!answer) return void res.writeHead(405).end();
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  Readable.fromWeb(answer.body).pipe(res);
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon", ".webp": "image/webp", ".mp4": "video/mp4" };

if (process.argv.includes("--serve")) {
  const port = Number(process.env.PORT ?? 4321);
  // Each rebuild is a fresh process, so every edited module is read again; in place, so files a page is loading stay put.
  const rebuild = () => execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--in-place"], { stdio: "inherit" });
  let built = 0;
  rebuild();
  createServer((req, res) => {
    try {
      if (new URL(req.url ?? "/", "http://x").pathname.replace(/\/$/, "") === "/api/audit") return void api(req, res);
      if (!extname(req.url ?? "") && Date.now() - built > 1000) {
        rebuild();
        built = Date.now();
      }
      let file = join(out, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
      if (existsSync(file) && statSync(file).isDirectory()) {
        // Pages link to their neighbours relatively, so a folder is always served with its trailing slash (as on Vercel).
        if (!req.url.split("?")[0].endsWith("/")) return void res.writeHead(308, { location: `${req.url.split("?")[0]}/` }).end();
        file = join(file, "index.html");
      }
      // As vercel.json does: /owner/name is the first page, which reads the repo from its address.
      if (!existsSync(file) && /^\/[\w.-]+\/[\w.-]+\/?$/.test(new URL(req.url ?? "/", "http://x").pathname)) file = join(out, "index.html");
      if (!existsSync(file)) return void res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
      const body = readFileSync(file);
      const type = TYPES[extname(file)] ?? "application/octet-stream";
      // A film is asked for in parts, to skip through it.
      const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      if (!part) return void res.writeHead(200, { "content-type": type, "accept-ranges": "bytes" }).end(body);
      const end = Math.min(part[2] ? Number(part[2]) : body.length - 1, body.length - 1);
      res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${part[1]}-${end}/${body.length}` }).end(body.subarray(Number(part[1]), end + 1));
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain" }).end(String(err?.stack ?? err));
    }
  }).listen(port, () => console.log(`open-mic.dev, locally: http://localhost:${port}`));
} else {
  const pages = await build({ clean: !process.argv.includes("--in-place") });
  if (!process.argv.includes("--in-place")) console.log(`built ${pages} pages into dist/`);
}
