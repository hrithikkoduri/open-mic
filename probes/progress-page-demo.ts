// Serves the progress page locally for a look: a playground's real plan, with one finished round and one pair live.
// The state is made up for the look; nothing runs. Run: npx tsx probes/progress-page-demo.ts <repo> <playground>
import { readPlan } from "@agent-playground/runta";
import { startProgressServer, writeLiveTurns, writeState } from "@agent-playground/runner";
import { samplePairs } from "@agent-playground/core";

const [repo, name] = process.argv.slice(2);
if (!repo || !name) throw new Error("usage: progress-page-demo.ts <repo> <playground>");
const pg = { repo, name };
const plan = readPlan(pg);
const { core, fresh } = samplePairs(plan, 1);
const at = new Date().toISOString();
const pairs = [...core, ...fresh].map((p, i) => ({
  ...p,
  status: "done" as const,
  pass: i % 3 !== 0,
  ...(i % 3 === 0 && { blame: "agent" as const }),
  reason: i % 3 === 0 ? "Changed booking IR-D204 instead of LL0EZ6." : "Asked for the confirmation number first and changed only LL0EZ6.",
  usd: 0.02,
}));
writeState(pg, {
  playground_id: name,
  status: "running",
  budget: { limit_usd: plan.budget_usd, spent_usd: 0.61, warned: false },
  rounds: [
    { n: 1, status: "done", started_at: at, ended_at: at, commit: "a1b2c3d", pairs, core_pass_rate: 0.6, fresh_pass_rate: 0.5, usd: 0.48 },
    { n: 2, status: "running", started_at: at, pairs: pairs.map((p, i) => ({ task_id: p.task_id, persona_id: p.persona_id, kind: p.kind, status: i === 0 ? "running" : "queued" })), usd: 0.13 },
  ],
});
writeLiveTurns(pg, 2, pairs[0].task_id, pairs[0].persona_id, [
  { role: "user", text: "hi can u move my seat to 12C", at },
  { role: "step", text: 'handoff {"from":"Triage Agent","to":"Seat and Special Services Agent"}', at },
  { role: "agent", text: "Sure! Could you give me your confirmation number first?", at },
]);
const server = await startProgressServer({ playground: pg, token: "local-look-token-0123456789", port: 8797, host: "127.0.0.1" });
console.log(`http://127.0.0.1:${server.port}/?t=local-look-token-0123456789`);
