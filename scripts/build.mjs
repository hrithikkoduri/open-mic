// Builds the two single-file programs: dist/apl.mjs (the user's `apl` command) and dist/apl-harness.mjs
// (the harness that runs on the agent computer).
import { chmodSync } from "node:fs";
import { build } from "esbuild";

const requireShim = "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);";
const common = { bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "info" };

await build({ ...common, entryPoints: ["packages/runner/src/apl.ts"], outfile: "dist/apl.mjs", external: ["esbuild"], banner: { js: `#!/usr/bin/env node\n${requireShim}` } });
chmodSync("dist/apl.mjs", 0o755);
await build({ ...common, entryPoints: ["packages/harness/src/cli.ts"], outfile: "dist/apl-harness.mjs", banner: { js: requireShim } });
