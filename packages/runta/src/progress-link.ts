// The progress page's link (SPEC §5.6). setup_playground_computer makes a secret token and writes the link to a file
// on the playground computer, because the runtime id is only known outside it. `open-mic link` and rounds_guide read it.
import { existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import type { PlaygroundRef } from "@open-mic/core";
import { computerName, type Account } from "./playground.ts";
import { sh, type RuntimeLike } from "./shell.ts";

export const PROGRESS_PORT = 8080;
export const PROGRESS_FILE = "/opt/open-mic/progress.json";

export interface ProgressLink {
  playground: string;
  url: string;
  token: string;
}

export const newProgressToken = () => randomBytes(24).toString("base64url");
export const progressUrl = (runtimeId: string, token: string) => `https://${PROGRESS_PORT}-${runtimeId}.runta.dev/?t=${token}`;

/** On the playground computer: the link setup wrote, or undefined anywhere else. */
export function localProgressLink(file = PROGRESS_FILE): ProgressLink | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as ProgressLink) : undefined;
}

/** From the laptop: the link on a playground's playground computer, read over Runta exec. */
export async function remoteProgressLink({ runta }: Account, pg: PlaygroundRef): Promise<ProgressLink> {
  const name = computerName("playground", pg);
  const found = (await runta.runtimes.list(["running", "suspended", "paused", "shutdown"])).find((r) => r.name === name);
  if (!found) throw new Error(`no playground computer for playground ${pg.name} (${name}): ask Claude Code to run setup_playground_computer first`);
  if (String(found.cachedInfo.status) === "shutdown") throw new Error(`Runta shut down playground ${pg.name}'s computer: run open-mic connect ${pg.name} to start it again`);
  const rt = found as unknown as RuntimeLike;
  const r = await sh(rt, `cat ${PROGRESS_FILE}`, 30);
  if (r.code !== 0) throw new Error(`the playground computer has no progress page yet: run setup_playground_computer again`);
  return JSON.parse(r.out) as ProgressLink;
}
