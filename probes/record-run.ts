// A finished run, saved for replay on the watch page (the hosted demo): npx tsx probes/record-run.ts <raw dir> <out.json>
// The raw dir is a copy from the playground computer: playground/ (plan.yaml, state/), claude.jsonl (Claude Code's
// session log) and git/ (log.tsv, <sha>.patch). Uses the same functions as the live page (core/watch.ts). The progress
// link's token is stripped from everything.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { assembleRun, commitRound, parsePatch, Plan, playgroundBranch, type PlaygroundState } from "../packages/core/src/index.ts";

const [raw, out, playground = "booking-safety", repo = "airline-fresh"] = process.argv.slice(2);
if (!raw || !out) throw new Error("usage: record-run.ts <raw dir> <out.json> [playground] [repo]");

const commits = readFileSync(join(raw, "git/log.tsv"), "utf8")
  .trim()
  .split("\n")
  .map((line) => {
    const [sha, at, subject] = line.split("\t");
    return { sha: sha.slice(0, 7), at, subject, round: commitRound(subject), files: parsePatch(readFileSync(join(raw, `git/${sha}.patch`), "utf8")) };
  });

const run = assembleRun({
  playground,
  repo,
  branch: playgroundBranch(playground),
  plan: Plan.parse(parse(readFileSync(join(raw, "playground/plan.yaml"), "utf8"))),
  state: JSON.parse(readFileSync(join(raw, "playground/state/state.json"), "utf8")) as PlaygroundState,
  pairFile(round, taskId, personaId) {
    const file = join(raw, `playground/state/round-${round}/${taskId}__${personaId}.json`);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  },
  claudeLog: readFileSync(join(raw, "claude.jsonl"), "utf8"),
  commits,
  recorded: true,
});
const json = JSON.stringify(run);
if (/[?&]t=[A-Za-z0-9_-]{10,}/.test(json)) throw new Error("the recording still holds a progress link token");
writeFileSync(out, json);
const conversations = run.rounds.reduce((a, r) => a + r.pairs.length, 0);
console.log(
  `${out}: ${(json.length / 1024).toFixed(0)} KB · ${run.rounds.length} rounds · ${conversations} conversations · ${run.claude.length} Claude Code events · ${commits.length} commits${run.pr ? ` · ${run.pr.url}` : ""}`,
);
