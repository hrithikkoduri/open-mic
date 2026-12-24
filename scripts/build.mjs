// Builds the single-file programs in dist/:
//   open-mic.mjs          the `open-mic` command (laptop and playground computer)
//   open-mic-mcp.mjs      the MCP server, for the playground computer (no checkout there)
//   open-mic-harness.mjs  the harness that runs on the agent computer
// The watch page (packages/progress-page) is built first and put inside open-mic.mjs as one HTML file, scripts and styles
// inline, so the playground computer serves it with no other file.
import { execFileSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

function watchPage() {
  const dir = "packages/progress-page";
  execFileSync("npm", ["run", "build", "--silent", "-w", "@open-mic/progress-page"], { stdio: "inherit" });
  const asset = (path) => readFileSync(join(dir, "dist", path.replace(/^\.?\//, "")), "utf8");
  const html = readFileSync(join(dir, "dist/index.html"), "utf8")
    .replace(/<script type="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g, (_, src) => `<script type="module">${asset(src).replace(/<\/script/g, "<\\/script")}</script>`)
    .replace(/<link rel="stylesheet"[^>]*\bhref="(?!https?:)([^"]+)"[^>]*>/g, (_, href) => `<style>${asset(href)}</style>`);
  if (/(?:src|href)="\.?\/?assets\//.test(html)) throw new Error("the watch page still points at a separate file: it must be one self-contained HTML file");
  writeFileSync(join(dir, "dist/watch.html"), html);
  return html;
}
const page = watchPage();
/** The report PDF's typeface, inside the bundle like the page (packages/runner/src/report-pdf.ts). */
const fonts = Object.fromEntries(["Regular", "Medium", "SemiBold"].map((w) => [w, readFileSync(`packages/runner/src/fonts/Geist-${w}.ttf`, "base64")]));

// Under a name of its own: a bundled library may import createRequire too (pdfkit does), and one file can't declare it twice.
const requireShim = "import { createRequire as openMicRequire } from 'node:module'; const require = openMicRequire(import.meta.url); const openMicFile = import.meta.filename;";
// pdfkit's own build with its data files inside: a single-file program has nowhere to read them from.
const common = { bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "info", external: ["esbuild"], alias: { pdfkit: join(process.cwd(), "node_modules/pdfkit/js/pdfkit.standalone.js") }, define: { __filename: "openMicFile" } };

await build({
  ...common,
  entryPoints: ["packages/runner/src/open-mic.ts"],
  outfile: "dist/open-mic.mjs",
  banner: { js: `#!/usr/bin/env node\n${requireShim}` },
  define: { ...common.define, __WATCH_PAGE__: JSON.stringify(page), __REPORT_FONTS__: JSON.stringify(fonts) },
});
chmodSync("dist/open-mic.mjs", 0o755);
await build({ ...common, entryPoints: ["packages/mcp/src/server.ts"], outfile: "dist/open-mic-mcp.mjs", banner: { js: requireShim }, define: { ...common.define, __REPORT_FONTS__: "undefined" } });
await build({ ...common, entryPoints: ["packages/harness/src/cli.ts"], outfile: "dist/open-mic-harness.mjs", banner: { js: requireShim } });

// Each must at least start: the tests run from source, so only this sees a bundle that can't.
execFileSync(process.execPath, ["dist/open-mic.mjs", "--help"], { stdio: ["ignore", "ignore", "inherit"], timeout: 20_000 });
execFileSync(process.execPath, ["dist/open-mic-mcp.mjs"], { input: "", stdio: ["pipe", "ignore", "inherit"], timeout: 20_000 });
execFileSync(process.execPath, ["--check", "dist/open-mic-harness.mjs"], { stdio: "inherit" });

// The Claude Code plugin carries the package's version, so `open-mic setup` after an upgrade installs the new files.
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const pluginFile = ".claude-plugin/plugin.json";
const plugin = JSON.parse(readFileSync(pluginFile, "utf8"));
if (plugin.version !== version) writeFileSync(pluginFile, JSON.stringify({ ...plugin, version }, null, 2) + "\n");
