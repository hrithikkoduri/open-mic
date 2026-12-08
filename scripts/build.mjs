// Builds the single-file programs in dist/:
//   apl.mjs          the `apl` command (laptop and playground computer)
//   apl-mcp.mjs      the MCP server, for the playground computer (no checkout there)
//   apl-harness.mjs  the harness that runs on the agent computer
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const requireShim = "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);";
const common = { bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "info", external: ["esbuild"] };

await build({ ...common, entryPoints: ["packages/runner/src/apl.ts"], outfile: "dist/apl.mjs", banner: { js: `#!/usr/bin/env node\n${requireShim}` } });
chmodSync("dist/apl.mjs", 0o755);
await build({ ...common, entryPoints: ["packages/mcp/src/server.ts"], outfile: "dist/apl-mcp.mjs", banner: { js: requireShim } });
await build({ ...common, entryPoints: ["packages/harness/src/cli.ts"], outfile: "dist/apl-harness.mjs", banner: { js: requireShim } });

// The Claude Code plugin carries the package's version, so `apl setup` after an upgrade installs the new files.
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const pluginFile = ".claude-plugin/plugin.json";
const plugin = JSON.parse(readFileSync(pluginFile, "utf8"));
if (plugin.version !== version) writeFileSync(pluginFile, JSON.stringify({ ...plugin, version }, null, 2) + "\n");
