// The agents the desktop app knows, as JSON (apps/desktop):
//   open-mic agents --json            each one's folder, its audit, its sessions
//   open-mic agents --json --add      adds one: {"folder": …} or {"link": …} on stdin. A GitHub link is cloned first, to
//                                     ~/Open Mic/<name>, because the tests and the fixes need the code on this computer
//   open-mic agents --json --forget   {"folder": …} on stdin: takes it off the list; its files stay
// The list is only folders. What each holds is read from the folder and from Runta every time.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { agentName, type AuditRecord, findAuditText, keepOutOfGit, readAudit } from "@open-mic/core";
import { credentialsPath } from "@open-mic/runta";
import { appSessions, type AppSession } from "./app-bridge.ts";
import { stdin } from "./app-studio.ts";

export interface AppAgent {
  folder: string;
  /** What it is called: its name in the audit, else its folder's. */
  name: string;
  /** owner/name on GitHub, when the folder came from there. */
  slug?: string;
  /** Undefined until the agent has been read. */
  audit?: AuditRecord;
  /** It was read by an older version, which left only a report: when. */
  reported_at?: string;
  sessions: AppSession[];
}

const listFile = () => join(dirname(credentialsPath()), "agents.json");
/** Where a repo given as a link is cloned. */
const clonesDir = () => join(homedir(), "Open Mic");

export function knownFolders(file = listFile()): string[] {
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { folders: string[] }).folders;
  } catch {
    return []; // none added yet
  }
}
function saveFolders(folders: string[], file = listFile()) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ folders }, null, 2) + "\n");
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();

/** owner/name from a GitHub link, however it is written; undefined when it isn't one. */
export function githubSlug(link: string): string | undefined {
  const m = /^(?:https?:\/\/(?:www\.)?github\.com\/|(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)/.exec(link.trim());
  const name = m?.[2].replace(/\.git$/, "");
  return m && name && !/^\.+$/.test(name) ? `${m[1]}/${name}` : undefined;
}
const slugOf = (folder: string): string | undefined => {
  try {
    return githubSlug(git(folder, "remote", "get-url", "origin"));
  } catch {
    return undefined; // no git, or no origin
  }
};

/** The folder a repo's clone goes in: its name, or name-owner when another repo already has that name there. */
export function cloneFolder(slug: string, dir = clonesDir(), at: (folder: string) => string | undefined = slugOf): { folder: string; there: boolean } {
  const [owner, name] = slug.split("/");
  for (const folder of [join(dir, name), join(dir, `${name}-${owner}`)]) {
    if (!existsSync(folder)) return { folder, there: false };
    if (at(folder)?.toLowerCase() === slug.toLowerCase()) return { folder, there: true };
  }
  throw new Error(`${join(dir, name)} is taken by something else: move it, then try again`);
}

function clone(link: string): string {
  const slug = githubSlug(link);
  if (!slug) throw new Error("That isn't a GitHub link. It looks like github.com/owner/name.");
  // A folder the app already knows, wherever it is, is that agent: no second copy.
  const known = knownFolders().find((f) => existsSync(f) && slugOf(f)?.toLowerCase() === slug.toLowerCase());
  if (known) return known;
  const { folder, there } = cloneFolder(slug);
  if (there) return folder;
  mkdirSync(dirname(folder), { recursive: true });
  try {
    git(dirname(folder), "clone", "--quiet", `https://github.com/${slug}.git`, folder);
  } catch (err) {
    const why = String((err as { stderr?: string }).stderr ?? err);
    if (/not found|could not read Username|Authentication failed/i.test(why)) throw new Error(`GitHub can't show ${slug} to this Mac. Check the link; if it's private, choose its folder instead.`);
    if (/Could not resolve host|unable to access/i.test(why)) throw new Error("Couldn't reach GitHub. Check the connection and try again.");
    throw new Error(`Couldn't get ${slug} from GitHub: ${why.trim().split("\n").at(-1)}`);
  }
  return folder;
}

/** The repo's top folder: the one picked, or the one it is inside. */
function topOf(folder: string): string {
  if (!existsSync(folder)) throw new Error("That folder isn't there any more.");
  try {
    return git(folder, "rev-parse", "--show-toplevel");
  } catch {
    return realpathSync(folder); // not a git repo: read it as it is
  }
}

async function describe(folder: string, notes: string[]): Promise<AppAgent> {
  const slug = slugOf(folder);
  let audit: AuditRecord | undefined;
  try {
    audit = readAudit(folder);
  } catch {
    notes.push(`${folder.split("/").pop()}'s audit can't be read: read the agent again.`);
  }
  const report = audit ? undefined : findAuditText(folder);
  return { folder, name: agentName(folder), ...(slug && { slug }), ...(audit && { audit }), ...(report && { reported_at: statSync(report).mtime.toISOString() }), sessions: await appSessions(folder, notes) };
}

export async function agentsJson() {
  const v = parseArgs({ args: process.argv.slice(3), options: { json: { type: "boolean" }, add: { type: "boolean" }, forget: { type: "boolean" } } }).values;
  const known = knownFolders();
  if (v.add || v.forget) {
    const { folder, link } = JSON.parse(await stdin()) as { folder?: string; link?: string };
    if (v.forget) {
      saveFolders(known.filter((f) => f !== folder));
      return console.log(JSON.stringify({ ok: true }));
    }
    const top = link === undefined ? topOf(folder ?? "") : clone(link);
    if (top === homedir() || top === "/") throw new Error("Pick your agent's own folder, not your whole home folder.");
    keepOutOfGit(top);
    saveFolders([top, ...known.filter((f) => f !== top)]);
    return console.log(JSON.stringify({ folder: top }));
  }
  const notes: string[] = [];
  const agents = await Promise.all(known.filter(existsSync).map((f) => describe(f, notes)));
  console.log(JSON.stringify({ agents, notes: [...new Set(notes)] }));
}
