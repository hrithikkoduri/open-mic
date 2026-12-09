// Builds open-mic.dev into dist/: plain HTML, one stylesheet, a few lines of script. No framework.
//   node build.mjs           build
//   node build.mjs --serve   build, then serve dist/ on http://localhost:4321 and rebuild on every request
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "dist");

async function build({ clean = true } = {}) {
  // Pages are plain modules; a fresh import each time picks up edits while serving.
  const fresh = (file) => import(`${join(here, "src", file)}?${Date.now()}`);
  const { home } = await fresh("home.mjs");
  const { favicon } = await fresh("brand.mjs");
  const { demo } = await fresh("demo.mjs");
  const docs = existsSync(join(here, "src", "docs.mjs")) ? (await fresh("docs.mjs")).docsPages() : [];

  if (clean) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(here, "public"), out, { recursive: true });
  const write = (path, html) => {
    const file = join(out, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  };
  write("index.html", home());
  write("favicon.svg", favicon());
  write("demo/index.html", demo());
  for (const { path, html } of docs) write(path, html);
  return 2 + docs.length;
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".ico": "image/x-icon" };

if (process.argv.includes("--serve")) {
  const port = Number(process.env.PORT ?? 4321);
  let built = 0;
  await build();
  createServer(async (req, res) => {
    try {
      // A page request rebuilds in place (at most once a second), so the files a page is still loading stay put.
      if (!extname(req.url ?? "") && Date.now() - built > 1000) {
        await build({ clean: false });
        built = Date.now();
      }
      let file = join(out, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
      if (!existsSync(file)) return void res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain" }).end(String(err?.stack ?? err));
    }
  }).listen(port, () => console.log(`open-mic.dev, locally: http://localhost:${port}`));
} else {
  console.log(`built ${await build()} pages into dist/`);
}
