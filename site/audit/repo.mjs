// A public GitHub repo, from its link, held in memory. Nothing is written to disk and nothing in it is ever run: the
// archive is unpacked into a map of text files, and links inside it are ignored.
import { gunzipSync } from "node:zlib";

const MAX_DOWNLOAD = 60_000_000;
const MAX_UNPACKED = 400_000_000;
const MAX_TEXT_FILE = 400_000;
const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

/** A failure the visitor can act on: its message is shown as it is. */
export class AuditError extends Error {}

/** "github.com/a/b", "https://github.com/a/b/tree/main/x", "git@github.com:a/b.git" or "a/b". */
export function parseRepo(link) {
  const text = String(link ?? "").trim().replace(/^git@github\.com:/i, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "");
  const [owner, name] = text.split(/[/?#]/);
  const repo = name?.replace(/\.git$/i, "");
  if (/^[a-z]+:\/\//i.test(text) || !NAME.test(owner ?? "") || !NAME.test(repo ?? "") || /^\.+$/.test(repo)) throw new AuditError("That doesn't look like a GitHub repo. Try github.com/owner/name.");
  return { owner, repo, slug: `${owner}/${repo}` };
}

const github = (path, token, fetchFn) =>
  fetchFn(`https://api.github.com${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "open-mic-audit", ...(token && { authorization: `Bearer ${token}` }) } });

/** The repo's own facts, and the commit the audit reads, so every link to a line stays right after the next push. */
export async function repoFacts({ slug }, { token, fetchFn = fetch } = {}) {
  const res = await github(`/repos/${slug}`, token, fetchFn);
  if (res.status === 404) throw new AuditError("We can't see that repo. It may be private or misspelled. For a private repo, run the audit on your own computer.");
  if (res.status === 403 || res.status === 429) throw new AuditError("GitHub is limiting our requests right now. Try again in a few minutes.");
  if (!res.ok) throw new AuditError(`GitHub answered with an error (${res.status}). Try again in a minute.`);
  const facts = await res.json();
  const head = await github(`/repos/${slug}/commits/${encodeURIComponent(facts.default_branch)}`, token, fetchFn);
  if (!head.ok) throw new AuditError("That repo has no commits to read.");
  return { slug: facts.full_name, about: facts.description ?? "", stars: facts.stargazers_count, sha: (await head.json()).sha };
}

async function limited(res, max) {
  const parts = [];
  let size = 0;
  for await (const part of res.body) {
    size += part.length;
    if (size > max) throw new AuditError("That repo is too big to read here. Run the audit on your own computer instead.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Path to text, for every text file in the repo at that commit. */
export async function repoFiles({ slug, sha }, { fetchFn = fetch } = {}) {
  const res = await fetchFn(`https://codeload.github.com/${slug}/tar.gz/${sha}`, { headers: { "user-agent": "open-mic-audit" } });
  if (!res.ok) throw new AuditError(`GitHub wouldn't send that repo (${res.status}). Try again in a minute.`);
  return untar(gunzipSync(await limited(res, MAX_DOWNLOAD), { maxOutputLength: MAX_UNPACKED }));
}

const field = (block, from, to) => block.toString("utf8", from, to).replace(/\0.*$/s, "");

/** A tar archive's text files, without the folder GitHub wraps them in. */
export function untar(tar) {
  const files = new Map();
  let longName;
  for (let at = 0; at + 512 <= tar.length; ) {
    const head = tar.subarray(at, at + 512);
    if (head[0] === 0) break;
    const size = parseInt(field(head, 124, 136).trim() || "0", 8);
    const type = String.fromCharCode(head[156] || 48);
    const body = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") longName = /(?:^|\n)\d+ path=([^\n]+)/.exec(body.toString("utf8"))?.[1];
    else if (type === "L") longName = field(body, 0, body.length);
    else if (type === "0") {
      const prefix = field(head, 345, 500);
      const path = (longName ?? (prefix ? `${prefix}/` : "") + field(head, 0, 100)).replace(/^[^/]+\//, "");
      longName = undefined;
      if (size <= MAX_TEXT_FILE && !body.subarray(0, 8000).includes(0)) files.set(path, body.toString("utf8"));
    }
  }
  return files;
}
