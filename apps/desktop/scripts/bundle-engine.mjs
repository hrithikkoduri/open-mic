// Puts Open Mic's engine where the app's build picks it up (src-tauri/engine/, bundled as a resource): the built
// package (the CLI, the MCP server, the harness, the skill, the plugin files) and the Node that runs it, so the app
// needs neither `npm install -g open-mic` nor Node on the person's computer.
//   node scripts/bundle-engine.mjs [--arch arm64|x64]
// Node comes from nodejs.org, pinned to one version and checked against its published SHA-256 before it is used.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NODE = "v22.12.0"; // the version the playground and agent computers run Open Mic on (runta agent-computer.ts)
const SHA256 = {
  "darwin-arm64": "293dcc6c2408da21562d135b0412525e381bb6fe150d688edb58fe850d0f3e13",
  "darwin-x64": "52bc25dd026db7247c3c00439afdb83e95087248267f02d6c1a7250d1f896173",
};

const here = dirname(fileURLToPath(import.meta.url));
const desktop = join(here, "..");
const repo = join(desktop, "..", "..");
const engine = join(desktop, "src-tauri", "engine");
const cache = join(desktop, ".cache");
const archFlag = process.argv.indexOf("--arch");
const arch = archFlag > 0 ? process.argv[archFlag + 1] : process.arch;
const target = `${process.platform}-${arch}`;
if (!SHA256[target]) throw new Error(`no pinned Node for ${target}: add its SHA-256 from https://nodejs.org/dist/${NODE}/SHASUMS256.txt`);

// 1. The package, built from this checkout.
execFileSync(process.execPath, [join(repo, "scripts", "build.mjs")], { cwd: repo, stdio: "inherit" });
rmSync(engine, { recursive: true, force: true });
const pkg = join(engine, "package");
mkdirSync(join(pkg, "dist"), { recursive: true });
for (const file of ["open-mic.mjs", "open-mic-mcp.mjs", "open-mic-harness.mjs"]) cpSync(join(repo, "dist", file), join(pkg, "dist", file));
for (const dir of ["skills", ".claude-plugin"]) cpSync(join(repo, dir), join(pkg, dir), { recursive: true });
for (const file of [".mcp.json", "LICENSE.md"]) cpSync(join(repo, file), join(pkg, file));
const { name, version, description, license, type } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
writeFileSync(join(pkg, "package.json"), JSON.stringify({ name, version, description, license, type }, null, 2) + "\n");

// 2. Node, checked against the pinned hash.
const tarball = `node-${NODE}-${target}.tar.gz`;
const saved = join(cache, tarball);
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
if (!existsSync(saved) || sha(saved) !== SHA256[target]) {
  mkdirSync(cache, { recursive: true });
  const res = await fetch(`https://nodejs.org/dist/${NODE}/${tarball}`);
  if (!res.ok) throw new Error(`couldn't fetch ${tarball}: ${res.status}`);
  writeFileSync(saved, Buffer.from(await res.arrayBuffer()));
}
if (sha(saved) !== SHA256[target]) throw new Error(`${tarball} doesn't match its published SHA-256: not using it`);
execFileSync("tar", ["-xzf", saved, "-C", engine, "--strip-components=2", `node-${NODE}-${target}/bin/node`]);
// 3. A release signs everything in the app with one identity (npm run release).
const identity = process.env.APPLE_SIGNING_IDENTITY;
if (identity)
  execFileSync("codesign", ["--force", "--options", "runtime", "--timestamp", "--entitlements", join(desktop, "src-tauri", "node.entitlements"), "--sign", identity, join(engine, "node")], {
    stdio: "inherit",
  });
console.log(`engine ready: Open Mic ${version} + Node ${NODE} (${target}) in ${engine}`);
