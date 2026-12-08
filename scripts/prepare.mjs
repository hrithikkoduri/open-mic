// Runs on `npm install` from a checkout and on `npm install -g github:…`.
// In the GitHub install, npm builds the clone with an inner `npm install`, but the outer -g leaks into it through
// npm_config_* environment variables (npm/@npmcli/config set-envs), so the build tools land in the global folder
// instead of the clone and the build can't find esbuild. When they're missing, install them here without those
// settings (--ignore-scripts so this script doesn't run again), then build.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync("node_modules/esbuild")) {
  const env = { ...process.env };
  for (const key of ["npm_config_global", "npm_config_location", "npm_config_prefix", "npm_config_local_prefix", "npm_config_global_prefix"]) delete env[key];
  execFileSync("npm", ["install", "--include=dev", "--ignore-scripts", "--no-audit", "--no-fund", "--no-save"], { stdio: "inherit", env });
}
execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "inherit" });
