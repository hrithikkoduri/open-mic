// Checks the built site: every local link, image, script and stylesheet in dist/ must lead to a file, and every
// #fragment to an id on that page. Run after a build: npm run check
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "dist");
const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) walk(file);
    else if (name.endsWith(".html")) pages.push(file);
  }
})(dist);

const ids = (file) => new Set([...readFileSync(file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const broken = [];
let checked = 0;
for (const page of pages) {
  if (/(^|\/)(demo|watch)\/run\//.test(relative(dist, page))) continue; // the product's own build
  const html = readFileSync(page, "utf8");
  for (const [, , url] of html.matchAll(/\s(href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(url)) continue;
    checked++;
    const [path, hash] = url.split("#");
    let target = !path ? page : path.startsWith("/") ? join(dist, path) : join(dirname(page), path);
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
    if (!existsSync(target)) broken.push(`${relative(dist, page)}: ${url} (no such file)`);
    else if (hash && target.endsWith(".html") && !ids(target).has(hash)) broken.push(`${relative(dist, page)}: ${url} (no such heading)`);
  }
}
if (broken.length) {
  console.error(broken.join("\n"));
  process.exit(1);
}
console.log(`${pages.length} pages, ${checked} local links and files: all found`);
