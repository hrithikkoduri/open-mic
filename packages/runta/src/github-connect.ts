// Connecting GitHub to Runta, on a page the user opens. Approving it again also refreshes Runta's list of their repos: new
// ones appear and renamed ones are found (tested 2026-12-24: 52 repos became 59). A repo of an app that was once
// uninstalled stays lost, so after one approval that didn't help, nobody is asked again.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { configDir } from "./credentials.ts";
import type { Account } from "./playground.ts";

interface Asked {
  request_id: string;
  url: string;
  /** When the page was made, in ms. */
  at: number;
}
const askedFile = () => join(configDir(), "github-connect.json");
function lastAsked(): Asked | undefined {
  try {
    const a = JSON.parse(readFileSync(askedFile(), "utf8")) as Partial<Asked>;
    return a.request_id && a.url && a.at ? (a as Asked) : undefined;
  } catch {
    return undefined; // never asked
  }
}

/** pending until the user is done on GitHub, then installed; or denied, or expired. */
const statusOf = ({ rest }: Account, id: string): Promise<string> =>
  rest.api<{ data: { lifecycle: { status: string } } }>("GET", `/v2/github/authorization-requests/${id}`).then(
    ({ data }) => data.lifecycle.status,
    () => "expired",
  );

/** The page to connect GitHub. The same one while it can still be used, so asking twice leaves one request behind. */
export async function githubConnectPage(acct: Account, now = Date.now()): Promise<string> {
  const last = lastAsked();
  if (last && (await statusOf(acct, last.request_id)) === "pending") return last.url;
  const { data } = await acct.rest.api<{ data: { request_id: string; lifecycle: { authorization_url?: string } } }>("POST", "/v2/github/authorization-requests", {
    reason: "Open Mic: open the pull request with your agent's fixes",
  });
  const url = data.lifecycle.authorization_url;
  if (!url) throw new Error("Runta made no page to connect GitHub");
  writeFileSync(askedFile(), JSON.stringify({ request_id: data.request_id, url, at: now } satisfies Asked), { mode: 0o600 });
  return url;
}

/** The user approved GitHub on a page made after `since`: Runta's list is as fresh as it gets for what there was then. */
export async function approvedSince(acct: Account, since: number): Promise<boolean> {
  const last = lastAsked();
  return Boolean(last && last.at >= since && (await statusOf(acct, last.request_id)) === "installed");
}
