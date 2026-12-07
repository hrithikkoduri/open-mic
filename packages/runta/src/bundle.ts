// The harness goes to the agent computer as one JavaScript file. Built fresh each time (it takes ~30 ms),
// so the agent computer always runs the harness that matches this checkout.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export async function buildHarnessBundle(): Promise<string> {
  const outfile = `${root}dist/apl-harness.mjs`;
  await build({
    entryPoints: [`${root}packages/harness/src/cli.ts`],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile,
    logLevel: "silent",
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  return outfile;
}
