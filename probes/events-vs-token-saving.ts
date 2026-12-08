// Does Runta record usage events only when token saving is on? (FRICTION #26)
// Creates N pairs of fresh computers at the same moment: one with token saving + X-Ray on, one with it off.
// Each makes the same small OpenAI call through the key swap; we count the usage events Runta records.
// Every computer is deleted at the end. Prints no secret values.
// Run: npx tsx probes/events-vs-token-saving.ts [pairs=2]
import { account, keySecretName, sh, type RuntimeLike } from "@agent-playground/runta";

const pairs = Number(process.argv[2] ?? 2);
const acct = account();
const secret = (await acct.runta.secrets.list()).find((s) => s.displayName === keySecretName("openai"));
if (!secret) throw new Error("no OpenAI key stored: run apl key set openai");
const swap = [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }];
const ON = { llm_token_saving_policy: { json_array_enabled: true, log_enabled: true, search_results_enabled: true, git_diff_enabled: true }, llm_tool_io_capture_enabled: true };
const curl = `curl -s -o /dev/null -w '%{http_code}' https://api.openai.com/v1/responses -H 'Authorization: Bearer stub' -H 'content-type: application/json' -d '{"model":"gpt-5.4-mini","input":"ok","max_output_tokens":20}'`;
const clock = () => new Date().toISOString().slice(11, 19);

async function trial(label: string, settings: object) {
  let rt: RuntimeLike | undefined;
  try {
    rt = (await acct.runta.runtimes.create(`apl-ev-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, { vcpus: 2, memoryMib: 2048, timeoutMs: 400_000 })) as unknown as RuntimeLike;
    console.log(`[${clock()}] ${label}: computer ${rt.id.slice(0, 8)} ready`);
    await acct.rest.patchRuntime(rt.id, { ...settings, secret_configuration: swap });
    await new Promise((r) => setTimeout(r, 6000));
    const status = (await sh(rt, curl, 120)).out.trim();
    let events = 0;
    for (let i = 0; i < 10 && !events; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      events = (await acct.rest.api<{ data: { events: unknown[] } }>("GET", `/v2/events?runtime_id=${rt.id}&limit=50`)).data.events.length;
    }
    console.log(`[${clock()}] ${label.padEnd(16)} OpenAI answered ${status} → Runta recorded ${events} event(s)`);
    return events > 0;
  } finally {
    await rt?.delete();
  }
}

const results = { on: 0, off: 0 };
for (let i = 1; i <= pairs; i++) {
  console.log(`\npair ${i} of ${pairs}`);
  const [on, off] = await Promise.all([trial("token saving ON", ON), trial("token saving OFF", {})]);
  results.on += Number(on);
  results.off += Number(off);
}
console.log(`\nrecorded: ON ${results.on}/${pairs}, OFF ${results.off}/${pairs}. All computers deleted.`);
