// The watch page (SPEC §5.6) as one self-contained HTML file. The build (scripts/build.mjs) builds
// packages/progress-page and puts the result inside apl.mjs, so the playground computer needs no other file. Run from
// source, it is the page as last built in this checkout.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

declare const __WATCH_PAGE__: string | undefined;

const NOT_BUILT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Agent Playground</title></head><body><p>The watch page isn't built in this checkout. Run <code>npm run build</code>.</p></body></html>`;

export function PROGRESS_PAGE(): string {
  if (typeof __WATCH_PAGE__ === "string") return __WATCH_PAGE__;
  const built = fileURLToPath(new URL("../../progress-page/dist/watch.html", import.meta.url));
  return existsSync(built) ? readFileSync(built, "utf8") : NOT_BUILT;
}
