// The token-saving check, live: sets up the agent computer (new harness and proxy), runs a small round (token saving
// off), then the check: the round's agent requests replayed off and on, and the same core pairs with saving on; then
// the report's numbers. Checks that token saving is back off and the network still locked after.
// State goes to a scratch folder, not the agent's repo. Costs a few cents.
// Run: npx tsx probes/token-saving-check.ts <scratch dir> [repo] [playground] [pairs=2]
import { account, buildHarnessBundle, checkLocked, findAgentComputer, harnessLink, readAgentConfig, readPlan, readPrices, setupForPlayground } from "@open-mic/runta";
import { readState, reportData, runRound } from "@open-mic/runner";

const [scratch, repo = `${process.env.HOME}/dev/airline-agent-m5`, name = "wrong-booking", pairs = "2"] = process.argv.slice(2);
if (!scratch) throw new Error("usage: token-saving-check.ts <scratch dir> [repo] [playground] [pairs]");
const t0 = Date.now();
const log = (what: string, value?: unknown) =>
  console.log(`[t+${((Date.now() - t0) / 1000).toFixed(0)}s] ${what}${value === undefined ? "" : `: ${typeof value === "string" ? value : JSON.stringify(value)}`}`);

const acct = account();
const real = { repo, name };
const here = { repo: scratch, name };
log("setup", Object.fromEntries((await setupForPlayground(acct, real, await buildHarnessBundle())).steps.map((s) => [s.step, s.seconds])));
const rt = await findAgentComputer(acct, real);
if (!rt) throw new Error("no agent computer: run setup_agent_computer first");
const plan = readPlan(real);
const link = harnessLink(rt, readAgentConfig(repo), { patchRuntime: acct.rest.patchRuntime });
const policy = async () => (await acct.rest.api<{ data: { llm_token_saving_policy?: unknown } }>("GET", `/v2/runtimes/${rt.id}`)).data.llm_token_saving_policy ?? "not set";

log("token saving before", await policy());
for (const [round, token_saving] of [
  [1, false],
  [2, true],
] as const) {
  log(`round ${round}${token_saving ? " (token saving on)" : ""}: starting`);
  await runRound({ playground: here, round, plan, prices: readPrices(repo), link, max_pairs: Number(pairs), ...(token_saving && { token_saving }) });
  const r = readState(here, plan).rounds.find((x) => x.n === round)!;
  log(
    `round ${round}`,
    r.pairs.map((p) => `${p.task_id}×${p.persona_id}: ${p.status} ${p.pass ? "pass" : "fail"} ${p.agent_input_tokens ?? "?"} input tokens $${(p.agent_usd ?? 0).toFixed(4)}`).join(" | "),
  );
}
log("replay (saving off vs on)", readState(here, plan).rounds.find((x) => x.n === 2)?.replay);
log("token saving after", await policy());
log("network after", await checkLocked(rt, "api.openai.com"));
log("report: token_saving", reportData(readState(here, plan)).token_saving);
