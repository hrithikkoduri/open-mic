// Do Runta's usage events go missing only on some gateway machines? (FRICTION #26)
// Creates N fresh computers at once. For each: which gateway signed the TLS certificate it sees (the gateway
// machine's id), one small OpenAI call through the key swap, then how many usage events Runta recorded.
// Every computer is deleted at the end. Prints no secret values.
// Run: npx tsx probes/events-vs-gateway.ts [computers=6]
import { account, keySecretName, sh, type RuntimeLike } from "@agent-playground/runta";

const n = Number(process.argv[2] ?? 6);
const acct = account();
const secret = (await acct.runta.secrets.list()).find((s) => s.displayName === keySecretName("openai"));
if (!secret) throw new Error("no OpenAI key stored: run apl key set openai");
const swap = [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }];
const curl = `curl -s -o /dev/null -w '%{http_code}' https://api.openai.com/v1/responses -H 'Authorization: Bearer stub' -H 'content-type: application/json' -d '{"model":"gpt-5.4-mini","input":"ok","max_output_tokens":20}'`;
const clock = () => new Date().toISOString().slice(11, 19);

async function trial(i: number): Promise<{ gateway: string; recorded: boolean } | undefined> {
  let rt: RuntimeLike | undefined;
  const name = `apl-gw-${Date.now().toString(36)}${i}`;
  try {
    rt = (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 2048, timeoutMs: 600_000 })) as unknown as RuntimeLike;
    await acct.rest.patchRuntime(rt.id, { secret_configuration: swap });
    await new Promise((r) => setTimeout(r, 6000));
    const gateway = (await sh(rt, "curl -sv https://api.openai.com -o /dev/null 2>&1 | grep -i 'issuer:'")).out
      .trim()
      .replace(/.*intermediate:/, "")
      .slice(0, 8);
    const status = (await sh(rt, curl, 120)).out.trim();
    let events = 0;
    for (let k = 0; k < 10 && !events; k++) {
      await new Promise((r) => setTimeout(r, 5000));
      events = (await acct.rest.api<{ data: { events: unknown[] } }>("GET", `/v2/events?runtime_id=${rt.id}&page_size=100`)).data.events.length;
    }
    console.log(`[${clock()}] computer ${rt.id.slice(0, 8)}  gateway ${gateway}  OpenAI ${status}  → events ${events}`);
    return { gateway, recorded: events > 0 };
  } catch (err) {
    console.log(`[${clock()}] computer ${name}: skipped (${(err as Error).message.slice(0, 80)})`);
    return undefined;
  } finally {
    // A boot that times out still leaves the computer running (FRICTION #5), so delete by name too.
    const leftover = rt ?? (await acct.runta.runtimes.list().catch(() => [])).find((r) => r.name === name);
    await leftover?.delete().catch(() => {});
  }
}

console.log(`${n} fresh computers, 3 at a time…`);
const results: Array<{ gateway: string; recorded: boolean }> = [];
for (let start = 0; start < n; start += 3) {
  const batch = await Promise.all(Array.from({ length: Math.min(3, n - start) }, (_, k) => trial(start + k)));
  for (const r of batch) if (r) results.push(r);
}
const byGateway = new Map<string, { recorded: number; total: number }>();
for (const r of results) {
  const g = byGateway.get(r.gateway) ?? { recorded: 0, total: 0 };
  g.total++;
  g.recorded += Number(r.recorded);
  byGateway.set(r.gateway, g);
}
console.log("\nby gateway machine:");
for (const [g, s] of byGateway) console.log(`  ${g}: recorded ${s.recorded}/${s.total}`);
console.log("All computers deleted.");
