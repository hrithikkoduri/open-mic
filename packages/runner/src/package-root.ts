// Where this install lives. Built, every module is one file in dist/, so its parent is the package: the Claude Code
// plugin and its marketplace (.claude-plugin/, .mcp.json, dist/, skills/).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const packageRoot = () => fileURLToPath(new URL("../", import.meta.url));

/** This install's version, from its package.json. */
export function version(): string {
  try {
    return (JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { version: string }).version;
  } catch {
    return "(version unknown)"; // a copy without package.json: never a reason to fail
  }
}
