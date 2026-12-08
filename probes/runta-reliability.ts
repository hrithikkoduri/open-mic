// Two questions, answered with evidence (FRICTION #26, #6):
//   A. Why do some computers get no usage events? For each fresh computer: where it runs (egress IP, gateway
//      certificate, hardware, kernel, DNS, every Runta setting), then one LLM call, then whether Runta recorded it.
//   B. Does token saving trim a custom agent's requests? The same agent-style request with big tool outputs
//      (a JSON array and a log dump), sent from computers with token saving on and off. Compared on the input
//      tokens OpenAI itself reports (independent of Runta's events), plus Runta's token-savings and X-Ray data.
// Every computer is deleted at the end. Prints no secret values. Results also go to probes/out/runta-reliability.json.
// Run: npx tsx probes/runta-reliability.ts [batches=3]
import { mkdirSync, writeFileSync } from "node:fs";
import { account, keySecretName, sh, type RuntimeLike } from "@agent-playground/runta";

const batches = Number(process.argv[2] ?? 3);
const acct = account();
const secret = (await acct.runta.secrets.list()).find((s) => s.displayName === keySecretName("openai"));
if (!secret) throw new Error("no OpenAI key stored: run apl key set openai");
const swap = [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }];
const SAVING_ON = { llm_token_saving_policy: { json_array_enabled: true, log_enabled: true, search_results_enabled: true, git_diff_enabled: true }, llm_tool_io_capture_enabled: true };
const clock = () => new Date().toISOString().slice(11, 19);
const log = (s: string) => console.log(`[${clock()}] ${s}`);

// An agent-style request: the model called a tool, and the tool returned a big JSON array and a log dump.
const rows = Array.from({ length: 150 }, (_, i) => ({ id: i, sku: `SKU-${1000 + i}`, name: `Item ${i}`, price: (i * 3.17).toFixed(2), stock: i % 7, warehouse: ["EU", "US", "APAC"][i % 3] }));
const logDump = Array.from({ length: 200 }, (_, i) => `2026-12-08T02:${String(i % 60).padStart(2, "0")}:00Z INFO worker-${i % 4} processed batch ${i} in ${(i % 9) * 11}ms status=ok`).join("\n");
const agentRequest = {
  model: "gpt-5.4-mini",
  max_output_tokens: 40,
  input: [
    { role: "user", content: "Which items are out of stock, and did the worker log any errors?" },
    { type: "function_call", call_id: "call_1", name: "list_inventory", arguments: "{}" },
    { type: "function_call_output", call_id: "call_1", output: JSON.stringify(rows) },
    { type: "function_call", call_id: "call_2", name: "read_worker_log", arguments: "{}" },
    { type: "function_call_output", call_id: "call_2", output: logDump },
  ],
  tools: [
    { type: "function", name: "list_inventory", parameters: { type: "object", properties: {} } },
    { type: "function", name: "read_worker_log", parameters: { type: "object", properties: {} } },
  ],
};
// The OpenAI Python client, as most agents use it; prints OpenAI's own usage numbers.
const pyClient = `import json,sys
from openai import OpenAI
r = OpenAI().responses.create(**json.load(open('/tmp/req.json')))
print(json.dumps({"input_tokens": r.usage.input_tokens, "request_id": r._request_id}))`;

interface Result {
  batch: number;
  saving: "on" | "off";
  runtime: string;
  where: Record<string, string>;
  settings: Record<string, unknown>;
  simple_call: string;
  agent_call?: { input_tokens: number; request_id: string };
  usage_events: number;
  token_savings: unknown;
  token_analysis: unknown;
  error?: string;
}

async function trial(batch: number, saving: "on" | "off"): Promise<Result> {
  const name = `apl-rel-${Date.now().toString(36)}${saving}${Math.random().toString(36).slice(2, 6)}`;
  let rt: RuntimeLike | undefined;
  const result: Result = { batch, saving, runtime: "", where: {}, settings: {}, simple_call: "", usage_events: 0, token_savings: null, token_analysis: null };
  try {
    rt = (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 2048, timeoutMs: 600_000 })) as unknown as RuntimeLike;
    result.runtime = rt.id;
    await acct.rest.patchRuntime(rt.id, { ...(saving === "on" ? SAVING_ON : {}), secret_configuration: swap });
    // Where it runs, before the network is touched further.
    const facts = await sh(
      rt,
      [
        "echo egress_ip=$(curl -s --max-time 8 https://api.ipify.org)",
        "echo gateway=$(curl -sv https://api.openai.com -o /dev/null 2>&1 | grep -i 'issuer:' | sed 's/.*intermediate://')",
        "echo kernel=$(uname -r)",
        "echo cpu=$(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2 | xargs)",
        "echo product=$(cat /sys/class/dmi/id/product_name 2>/dev/null)",
        "echo dns=$(grep -m1 nameserver /etc/resolv.conf | cut -d' ' -f2)",
        "echo route=$(ip route | awk '/default/{print $3; exit}')",
        "echo openai_ip=$(getent hosts api.openai.com | awk '{print $1; exit}')",
      ].join("; "),
      60,
    );
    for (const line of facts.out.trim().split("\n")) {
      const [k, ...v] = line.split("=");
      result.where[k] = v.join("=");
    }
    const raw = (await acct.rest.api<{ data: Record<string, unknown> }>("GET", `/v2/runtimes/${rt.id}`)).data;
    for (const [k, v] of Object.entries(raw))
      if (!/^(id|display_name|created_at|updated_at|revision|status|desired_status|owner_user_id|vnc_connection|secret_configuration)$/.test(k)) result.settings[k] = v;

    result.simple_call = (
      await sh(
        rt,
        `curl -s -o /dev/null -w '%{http_code}' https://api.openai.com/v1/responses -H 'Authorization: Bearer stub' -H 'content-type: application/json' -d '{"model":"gpt-5.4-mini","input":"ok","max_output_tokens":20}'`,
        120,
      )
    ).out.trim();
    await rt.files.write("/tmp/req.json", JSON.stringify(agentRequest));
    await rt.files.write("/tmp/agent.py", pyClient);
    const py = await sh(rt, "python3 -m venv /tmp/v && /tmp/v/bin/pip install -q openai >/dev/null 2>&1 && OPENAI_API_KEY=stub /tmp/v/bin/python /tmp/agent.py", 300);
    try {
      result.agent_call = JSON.parse(py.out.trim().split("\n").at(-1) ?? "");
    } catch {
      result.error = `agent call failed: ${(py.err || py.out).slice(-200)}`;
    }

    for (let k = 0; k < 12 && !result.usage_events; k++) {
      await new Promise((r) => setTimeout(r, 5000));
      result.usage_events = (await acct.rest.listEvents({ runtime_id: rt.id, kind: "llm_usage" })).length;
    }
    result.token_savings = (await acct.rest.api<{ data: { summary?: unknown } }>("GET", `/v2/token-savings?runtime_id=${rt.id}`)).data.summary ?? null;
    result.token_analysis = (await acct.rest.api<{ data: { summary?: unknown } }>("GET", `/v2/token-analysis?runtime_id=${rt.id}`)).data.summary ?? null;
    log(
      `batch ${batch} saving ${saving.padEnd(3)} ${rt.id.slice(0, 8)}  gw ${result.where.gateway?.slice(0, 8)}  ip ${result.where.egress_ip}  usage events ${result.usage_events}  OpenAI input tokens ${result.agent_call?.input_tokens ?? "?"}`,
    );
  } catch (err) {
    result.error = (err as Error).message.slice(0, 200);
    log(`batch ${batch} saving ${saving}: ${result.error}`);
  } finally {
    const leftover = rt ?? (await acct.runta.runtimes.list().catch(() => [])).find((r) => r.name === name);
    await leftover?.delete().catch(() => {});
  }
  return result;
}

const results: Result[] = [];
for (let b = 1; b <= batches; b++) {
  log(`batch ${b} of ${batches}: 3 computers (saving on, on, off)`);
  results.push(...(await Promise.all([trial(b, "on"), trial(b, "on"), trial(b, "off")])));
}
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
writeFileSync(new URL("./out/runta-reliability.json", import.meta.url), JSON.stringify(results, null, 2));

// A: what do recording and non-recording computers have in common?
const ok = results.filter((r) => !r.error || r.agent_call);
console.log(`\nA. usage events: recorded on ${ok.filter((r) => r.usage_events > 0).length} of ${ok.length} computers`);
for (const key of ["gateway", "egress_ip", "kernel", "cpu", "product", "dns", "route", "openai_ip"]) {
  const groups = new Map<string, { rec: number; all: number }>();
  for (const r of ok) {
    const g = groups.get(r.where[key] ?? "?") ?? { rec: 0, all: 0 };
    g.all++;
    g.rec += Number(r.usage_events > 0);
    groups.set(r.where[key] ?? "?", g);
  }
  console.log(`  by ${key.padEnd(9)} ${[...groups].map(([v, g]) => `${v.slice(0, 22)}: ${g.rec}/${g.all}`).join(" | ")}`);
}
// B: did token saving reduce what OpenAI counted?
const tokens = (s: "on" | "off") => ok.filter((r) => r.saving === s && r.agent_call).map((r) => r.agent_call!.input_tokens);
console.log(`\nB. OpenAI input tokens for the same request: saving ON ${JSON.stringify(tokens("on"))}  saving OFF ${JSON.stringify(tokens("off"))}`);
console.log(`   Runta token-savings (saving ON): ${JSON.stringify(ok.filter((r) => r.saving === "on").map((r) => r.token_savings))}`);
console.log(`   Runta X-Ray analysis (saving ON): ${JSON.stringify(ok.filter((r) => r.saving === "on").map((r) => r.token_analysis))}`);
console.log("\nAll computers deleted. Full results: probes/out/runta-reliability.json");
