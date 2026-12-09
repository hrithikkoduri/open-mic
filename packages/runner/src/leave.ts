// Leaving (SPEC §5.11). Two commands, both safe to type in the window's Commands tab:
//   apl logoff     closes the window on this machine; everything on Runta keeps running. `apl` comes back to it.
//   apl shutdown   ends it all: deletes this repo's computers on Runta (any run in progress dies with them), the keys
//                  and sign-in Agent Playground stored, and the window.
// Only this repo's own computers are ever deleted, found by their exact names. Stored keys are shared by every repo's
// playgrounds, so they go only when no other playground is left in the account.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { activityFile, handoffFile, keySecretName, listPlaygrounds, moveFile, playgroundBranch } from "@agent-playground/core";
import {
  account,
  computerName,
  configDir,
  credentialsPath,
  loadRuntaToken,
  GITHUB_BASIC_SECRET,
  GITHUB_TOKEN_SECRET,
  parseComputerName,
  playgroundRepoPath,
  RUNTA_TOKEN_SECRET,
  sh,
  type Account,
  type RuntimeLike,
} from "@agent-playground/runta";
import { bold, dim, ok } from "./style.ts";
import { aplTmux, farewellFile, windowSession } from "./window.ts";

function sessionOpen(session: string): boolean {
  try {
    aplTmux("has-session", "-t", session);
    return true;
  } catch {
    return false;
  }
}
const whereIs = (session: string) => {
  try {
    return aplTmux("show", "-t", session, "-v", "@apl_where");
  } catch {
    return "";
  }
};

export const LOGGED_OFF = [`  ${ok("Logged off. The run keeps going on Runta.")}`, `  Come back: run ${bold("apl")} in this folder. End everything: ${bold("apl shutdown")}.`, ""].join("\n");

export function logoff(repo: string) {
  const session = windowSession(repo);
  if (!sessionOpen(session)) return console.log(`\n  No Agent Playground window is open for this repo. Run ${bold("apl")} to open it.\n`);
  if (whereIs(session) !== "the playground computer") {
    console.log(`\n  Nothing runs on Runta yet: Claude Code is still on this machine, and closing the window would stop it.`);
    console.log(`  Log off once the run has moved to the playground computer (the Run view says when). To end everything: ${bold("apl shutdown")}.\n`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(farewellFile(session), LOGGED_OFF);
  aplTmux("kill-session", "-t", session); // the remote tmux keeps Claude Code and the rounds alive
}

export interface ShutdownFacts {
  /** This repo's computers still on Runta. */
  computers: Array<{ name: string; role: "agent" | "playground"; playground: string }>;
  /** Commits on a playground's branch that only its playground computer holds. */
  unpushed: Array<{ playground: string; commits: number }>;
  /** Agent Playground computers of other repos: while any exist, the stored keys stay. */
  otherComputers: number;
  secrets: string[];
  sshKey: boolean;
  signedIn: boolean;
  window: boolean;
}

/** What shutdown is about to remove, for the user to read before saying yes. */
export function shutdownSummary(f: ShutdownFacts): string[] {
  const lines = ["This ends Agent Playground for this repo:", ""];
  if (f.computers.length) for (const c of f.computers) lines.push(`  delete   the ${c.role} computer for ${c.playground} (${c.name}), and any run in progress on it`);
  else lines.push("  (no computers of this repo are on Runta)");
  for (const u of f.unpushed) lines.push(`  LOST     ${u.commits} commit${u.commits === 1 ? "" : "s"} of fixes for ${u.playground} that exist only on its playground computer (not pushed)`);
  if (f.computers.some((c) => c.role === "playground")) lines.push("  LOST     the recorded test conversations kept on the playground computer");
  if (f.otherComputers) lines.push(`  keep     the stored keys and your Runta sign-in: ${f.otherComputers} computer${f.otherComputers === 1 ? "" : "s"} of another repo's playground still use them`);
  else {
    for (const s of f.secrets) lines.push(`  remove   the Runta secret ${s}`);
    if (f.sshKey) lines.push("  remove   Agent Playground's own SSH key (here and in your Runta account)");
    if (f.signedIn) lines.push("  remove   your Runta sign-in on this machine");
  }
  if (f.window) lines.push("  close    the Agent Playground window");
  lines.push("", "  keep     your repo: the plan, the audit, and everything already pushed (the pull request)");
  return lines;
}

async function find(acct: Account, repo: string) {
  const mine = new Map(listPlaygrounds(repo).flatMap((name) => (["agent", "playground"] as const).map((role) => [computerName(role, { repo, name }), { role, playground: name }] as const)));
  const all = await acct.runta.runtimes.list(["running", "suspended", "paused", "creating"]);
  const computers = all.flatMap((rt) => (mine.has(rt.name) ? [{ rt: rt as unknown as RuntimeLike, name: rt.name, ...mine.get(rt.name)! }] : []));
  const otherComputers = all.filter((rt) => !mine.has(rt.name) && parseComputerName(rt.name)).length;
  const unpushed: ShutdownFacts["unpushed"] = [];
  for (const c of computers.filter((c) => c.role === "playground")) {
    const r = await sh(c.rt, `git -C ${playgroundRepoPath(repo)} rev-list --count refs/heads/${playgroundBranch(c.playground)} --not --remotes`, 30).catch(() => undefined);
    const commits = Number(r?.out.trim());
    if (r?.code === 0 && commits > 0) unpushed.push({ playground: c.playground, commits });
  }
  const names = new Set([GITHUB_TOKEN_SECRET, GITHUB_BASIC_SECRET, RUNTA_TOKEN_SECRET]);
  const secrets = (await acct.runta.secrets.list()).map((s) => s.displayName).filter((n) => names.has(n) || n.startsWith(keySecretName("")));
  return { computers, otherComputers, unpushed, secrets };
}

const sshKeyFile = () => join(configDir(), "ssh_ed25519");

export async function shutdown(repo: string, yes: boolean) {
  const session = windowSession(repo);
  let acct: Account | undefined;
  try {
    acct = account();
  } catch {
    acct = undefined; // not signed in: nothing of theirs is on Runta that we could reach
  }
  console.log(dim("\n  Looking at what is running…"));
  const found = acct ? await find(acct, repo) : { computers: [], otherComputers: 0, unpushed: [], secrets: [] };
  const facts: ShutdownFacts = { ...found, sshKey: existsSync(sshKeyFile()), signedIn: Boolean(acct) && existsSync(credentialsPath()), window: sessionOpen(session) };
  console.log(
    `\n${shutdownSummary(facts)
      .map((l) => `  ${l}`)
      .join("\n")}\n`,
  );
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`  Type ${bold("shutdown")} to go ahead, anything else to leave it all as it is: `)).trim().toLowerCase();
    rl.close();
    if (answer !== "shutdown") return console.log("\n  Nothing was changed.\n");
  }
  const done: string[] = [];
  for (const c of found.computers) {
    await c.rt.delete();
    done.push(`Deleted the ${c.role} computer for ${c.playground}`);
  }
  if (acct && !found.otherComputers) {
    for (const s of found.secrets) await acct.runta.secrets.delete(s);
    if (found.secrets.length) done.push(`Removed ${found.secrets.length} stored secret${found.secrets.length === 1 ? "" : "s"} from Runta`);
    if (facts.sshKey) {
      const publicKey = readFileSync(`${sshKeyFile()}.pub`, "utf8").trim().split(/\s+/)[1];
      const listed = await acct.rest.api<{ data: unknown }>("GET", "/v2/ssh-keys");
      const keys = (Array.isArray(listed.data) ? listed.data : (Object.values(listed.data as object).find(Array.isArray) ?? [])) as Array<{ id: string; public_key: string }>;
      const mine = keys.find((k) => k.public_key.includes(publicKey));
      if (mine) execFileSync("runta", ["ssh", "key", "rm", mine.id], { env: { ...process.env, RUNTA_TOKEN: loadRuntaToken() }, stdio: "ignore" });
      rmSync(sshKeyFile(), { force: true });
      rmSync(`${sshKeyFile()}.pub`, { force: true });
      done.push("Removed Agent Playground's SSH key");
    }
    if (facts.signedIn) {
      rmSync(credentialsPath(), { force: true });
      done.push("Signed out of Runta on this machine");
    }
  }
  for (const file of [handoffFile(repo), activityFile(repo), moveFile(repo)]) rmSync(file, { force: true });
  const farewell = [...done.map((d) => `  ${ok(d)}`), `  ${ok("Agent Playground is shut down for this repo.")}`, `  Start again any time: run ${bold("apl")} in this folder.`, ""].join("\n");
  if (!facts.window) return console.log(`\n${farewell}`);
  // Typed inside the window, this process dies with it: the terminal that opened the window prints the result.
  writeFileSync(farewellFile(session), farewell);
  try {
    execFileSync("tmux", ["display", "-p", "#{session_name}"], { stdio: "ignore" });
  } catch {
    console.log(`\n${farewell}`); // typed from another terminal: say it here too
  }
  aplTmux("kill-session", "-t", session);
}
