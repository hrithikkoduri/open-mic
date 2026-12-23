// Ending things from the desktop app, as JSON (apps/desktop). Without --yes each answers what would happen, for the
// app to show before the person confirms; with --yes it does it and answers what was done.
//   open-mic leave --json --what finish --playground <name> [--yes]    set one session aside (finish.ts)
//   open-mic leave --json --what shutdown [--yes]                      end Open Mic for this repo (leave.ts)
import { parseArgs } from "node:util";
import { finishNow, finishPlan } from "./finish.ts";
import { finishLines, shutdownLines } from "./leave-lines.ts";
import { shutDown, shutdownFacts } from "./leave.ts";

const answer = (o: object) => console.log(JSON.stringify(o));

export async function leaveJson(cwd: string) {
  const v = parseArgs({
    args: process.argv.slice(3),
    options: { json: { type: "boolean" }, repo: { type: "string" }, what: { type: "string" }, playground: { type: "string" }, yes: { type: "boolean" } },
  }).values;
  const repo = v.repo ?? cwd;
  if (v.what === "finish") {
    if (!v.playground) throw new Error("which playground?");
    const plan = await finishPlan(repo, v.playground);
    if (!plan) return answer({ already: true, lines: [], done: [] });
    if (!v.yes) return answer({ computers: [plan.playground, plan.agent].filter(Boolean).length, lines: finishLines(plan) });
    const done: string[] = [];
    await finishNow(plan, (line) => done.push(line));
    return answer({ done });
  }
  if (v.what === "shutdown") {
    const { acct, found, facts } = await shutdownFacts(repo);
    if (!v.yes) return answer({ computers: facts.computers.length, lines: shutdownLines(facts) });
    return answer({ done: await shutDown(repo, acct, found, facts) });
  }
  throw new Error("leave --what finish|shutdown");
}
