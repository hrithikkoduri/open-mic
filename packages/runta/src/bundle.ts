// The harness goes to the agent computer as one JavaScript file.
// From a checkout it is built fresh each time (~30 ms), so the agent computer runs the harness that matches the
// code. On the playground computer there is no checkout, so the prebuilt file shipped next to the MCP is used.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function buildHarnessBundle(): Promise<string> {
  const shipped = [process.env.OPEN_MIC_HARNESS_BUNDLE, fileURLToPath(new URL("./open-mic-harness.mjs", import.meta.url))].find((p): p is string => Boolean(p && existsSync(p)));
  if (shipped) return shipped;
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const outfile = `${root}dist/open-mic-harness.mjs`;
  const { build } = await import("esbuild");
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
