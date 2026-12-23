// Ending things from the desktop app, as JSON (apps/desktop). Without --yes each answers what would happen, for the
// app to show before the person confirms; with --yes it does it and answers what was done.
//   open-mic leave --json --what finish --playground <name> [--yes]    set one session aside (finish.ts)
//   open-mic leave --json --what shutdown [--yes]                      end Open Mic for this repo (leave.ts)
import { parseArgs } from "node:util";
import { finishNow, finishPlan } from "./finish.ts";
import { shutDown, shutdownFacts } from "./leave.ts";

/** One line of the confirmation: what happens to one thing. */
export interface LeaveLine {
  kind: "delete" | "lost" | "unknown" | "remove" | "keep" | "bring" | "start";
  text: string;
}

export async function leaveJson(cwd: string) {
  const v = parseArgs({
    args: process.argv.slice(3),
    options: { json: { type: "boolean" }, repo: { type: "string" }, what: { type: "string" }, playground: { type: "string" }, yes: { type: "boolean" } },
  }).values;
  const repo = v.repo ?? cwd;
  if (v.what === "finish") {
    if (!v.playground) throw new Error("which playground?");
    const plan = await finishPlan(repo, v.playground);
    if (!plan) return console.log(JSON.stringify({ already: true, lines: [], done: [] }));
    if (!v.yes) {
      const lines: LeaveLine[] = [];
      if (plan.startsFirst) lines.push({ kind: "start", text: "The playground computer is started first, to fetch the work (about a minute)" });
      if (plan.playground) lines.push({ kind: "bring", text: "The plan, every round's results, the report and the branch of fixes" });
      for (const [rt, role] of [
        [plan.playground, "playground"],
        [plan.agent, "agent"],
      ] as const)
        if (rt) lines.push({ kind: "delete", text: `The ${role} computer on Runta` });
      if (!plan.playground && !plan.agent) lines.push({ kind: "keep", text: "Nothing of it is on Runta: the session is only marked finished" });
      lines.push({ kind: "keep", text: `Its folder in your repo (.open-mic/${v.playground}/). The session is listed as finished` });
      return console.log(JSON.stringify({ computers: [plan.playground, plan.agent].filter(Boolean).length, lines }));
    }
    const done: string[] = [];
    const record = await finishNow(plan, (line) => done.push(line));
    return console.log(JSON.stringify({ done, record }));
  }
  if (v.what === "shutdown") {
    const { acct, found, facts } = await shutdownFacts(repo);
    if (!v.yes) {
      const lines: LeaveLine[] = [];
      for (const c of facts.computers) lines.push({ kind: "delete", text: `The ${c.role} computer for ${c.playground}, and any run in progress on it` });
      for (const p of facts.unchecked ?? [])
        lines.push({
          kind: "unknown",
          text: `${p} may have fixes that exist only on its playground computer. Runta shut it down, so this can't be checked without starting it: open ${p} first to be sure`,
        });
      for (const u of facts.unpushed) lines.push({ kind: "lost", text: `${u.commits} commit${u.commits === 1 ? "" : "s"} of fixes for ${u.playground} that exist only on its playground computer` });
      if (facts.computers.some((c) => c.role === "playground")) lines.push({ kind: "lost", text: "The recorded test conversations kept on the playground computer" });
      if (facts.otherComputers)
        lines.push({ kind: "keep", text: `Your stored keys and Runta sign-in: ${facts.otherComputers} computer${facts.otherComputers === 1 ? "" : "s"} of another repo still use them` });
      else {
        if (facts.secrets.length) lines.push({ kind: "remove", text: `${facts.secrets.length} key${facts.secrets.length === 1 ? "" : "s"} Open Mic stored in your Runta account` });
        if (facts.sshKey) lines.push({ kind: "remove", text: "Open Mic's own SSH key, here and in your Runta account" });
        if (facts.signedIn) lines.push({ kind: "remove", text: "Your Runta sign-in here" });
      }
      lines.push({ kind: "keep", text: "Your repo: the plan, the audit, and everything already pushed" });
      return console.log(JSON.stringify({ computers: facts.computers.length, lines }));
    }
    return console.log(JSON.stringify({ done: await shutDown(repo, acct, found, facts) }));
  }
  throw new Error("leave --what finish|shutdown");
}
