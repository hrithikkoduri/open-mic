// Does our counting proxy count every LLM call, whatever SDK the agent uses?
// One agent computer, the counting proxy in front of api.openai.com, and three agents built three ways:
//   1. the OpenAI Python client (honours base-URL settings)
//   2. the OpenAI Agents SDK, with a tool, so it makes several calls in one run
//   3. a Node script that hard-codes https://api.openai.com and streams chat completions (ignores base-URL settings)
// Each agent prints its own token counts; we compare them with what the proxy recorded. Deletes the computer.
// Run: npm run build && npx tsx probes/llm-proxy-check.ts
import { fileURLToPath } from "node:url";
import { account, installNodeCommand, keySecretName, mustSh, sh, type RuntimeLike } from "@agent-playground/runta";

const acct = account();
const secret = (await acct.runta.secrets.list()).find((s) => s.displayName === keySecretName("openai"));
if (!secret) throw new Error("no OpenAI key stored: run apl key set openai");
const clock = () => new Date().toISOString().slice(11, 19);
const log = (s: string) => console.log(`[${clock()}] ${s}`);
const H = "/opt/agent-playground";

const pythonClient = `from openai import OpenAI
r = OpenAI().responses.create(model="gpt-5.4-mini", input="Reply with one word: ok", max_output_tokens=30)
print({"calls": 1, "input": r.usage.input_tokens, "output": r.usage.output_tokens})`;

const agentsSdk = `import asyncio
from agents import Agent, Runner, function_tool
@function_tool
def flight_status(flight: str) -> str:
    """Status of a flight."""
    return f"{flight} is on time, gate B12"
agent = Agent(name="desk", model="gpt-5.4-mini", instructions="Use the tool, then answer in one sentence.", tools=[flight_status])
r = asyncio.run(Runner.run(agent, "Is PA441 on time?"))
u = r.context_wrapper.usage
print({"calls": u.requests, "input": u.input_tokens, "output": u.output_tokens})`;

const nodeHardcoded = `const res = await fetch("https://api.openai.com/v1/chat/completions", {
  method: "POST",
  headers: { authorization: "Bearer stub", "content-type": "application/json" },
  body: JSON.stringify({ model: "gpt-5.4-mini", stream: true, stream_options: { include_usage: true }, messages: [{ role: "user", content: "Reply with one word: ok" }] }),
});
let usage;
for (const line of (await res.text()).split("\\n")) {
  if (!line.startsWith("data: ") || line.includes("[DONE]")) continue;
  const chunk = JSON.parse(line.slice(6));
  if (chunk.usage) usage = chunk.usage;
}
console.log(JSON.stringify({ calls: 1, input: usage?.prompt_tokens, output: usage?.completion_tokens }));`;

let rt: RuntimeLike | undefined;
const name = `apl-proxy-${Date.now().toString(36)}`;
try {
  rt = (await acct.runta.runtimes.create(name, { vcpus: 2, memoryMib: 4096, timeoutMs: 600_000 })) as unknown as RuntimeLike;
  log(`agent computer ${rt.id.slice(0, 8)} ready`);
  await acct.rest.patchRuntime(rt.id, {
    secret_configuration: [{ secret_id: secret.id, egress_rules: [{ host_pattern: "api.openai.com", action: "header", name: "Authorization", value_template: "Bearer ${secret}" }] }],
  });

  log("installing Node, the harness bundle, and the three agents' libraries");
  await mustSh(rt, installNodeCommand, 300, "installing Node");
  await mustSh(rt, `mkdir -p ${H}`);
  await rt.files.upload(fileURLToPath(new URL("../dist/apl-harness.mjs", import.meta.url)), `${H}/apl-harness.mjs`);
  await mustSh(rt, "python3 -m venv /opt/agents && /opt/agents/bin/pip install -q openai openai-agents", 400, "pip install");
  await rt.files.write("/opt/agents/python_client.py", pythonClient);
  await rt.files.write("/opt/agents/agents_sdk.py", agentsSdk);
  await rt.files.write("/opt/agents/node_hardcoded.mjs", nodeHardcoded);

  log("starting the counting proxy: our certificate, real addresses, /etc/hosts");
  await mustSh(
    rt,
    `set -e
mkdir -p ${H}/proxy && cd ${H}/proxy
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=agent-playground counting proxy" -keyout ca.key -out ca.crt 2>/dev/null
for h in api.openai.com api.anthropic.com; do
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$h" -keyout $h.key -out $h.csr 2>/dev/null
  printf "subjectAltName=DNS:$h" > $h.ext
  openssl x509 -req -in $h.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 -extfile $h.ext -out $h.crt 2>/dev/null
done
cp ca.crt /usr/local/share/ca-certificates/agent-playground-proxy.crt && update-ca-certificates >/dev/null
openai=$(getent ahostsv4 api.openai.com | awk '{print $1}' | sort -u | head -3 | paste -sd, -)
anthropic=$(getent ahostsv4 api.anthropic.com | awk '{print $1}' | sort -u | head -3 | paste -sd, -)
cat > config.json <<JSON
{"upstream":{"api.openai.com":["$(echo $openai | sed 's/,/","/g')"],"api.anthropic.com":["$(echo $anthropic | sed 's/,/","/g')"]},
 "certs":{"api.openai.com":["${H}/proxy/api.openai.com.crt","${H}/proxy/api.openai.com.key"],"api.anthropic.com":["${H}/proxy/api.anthropic.com.crt","${H}/proxy/api.anthropic.com.key"]},
 "logFile":"/var/log/agent-playground-llm-calls.jsonl","port":443}
JSON
systemctl stop apl-llm-proxy 2>/dev/null || true
systemd-run --unit=apl-llm-proxy --collect node ${H}/apl-harness.mjs llm-proxy --config ${H}/proxy/config.json >/dev/null
sleep 1
printf "127.0.0.1 api.openai.com\\n127.0.0.1 api.anthropic.com\\n" >> /etc/hosts`,
    120,
    "starting the proxy",
  );
  const health = await sh(rt, "curl -s -o /dev/null -w '%{http_code}' https://api.openai.com/v1/models -H 'Authorization: Bearer stub'");
  log(`through the proxy, OpenAI answers: ${health.out.trim()}`);
  if (health.out.trim() !== "200") {
    const diag = await sh(
      rt,
      `systemctl status apl-llm-proxy --no-pager -n 0 | head -3; journalctl -u apl-llm-proxy --no-pager -n 15; echo ---config; cat ${H}/proxy/config.json; echo ---curl; curl -sv https://api.openai.com/v1/models -o /dev/null 2>&1 | head -20; echo ---listen; ss -ltnp | grep -E ':443' || echo nothing on 443`,
    );
    console.log(diag.out + diag.err);
  }

  const env =
    "OPENAI_API_KEY=stub SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt OPENAI_TRACING_DISABLED=1";
  const agents: Array<[string, string]> = [
    ["OpenAI Python client", `${env} /opt/agents/bin/python /opt/agents/python_client.py`],
    ["OpenAI Agents SDK (with a tool)", `${env} /opt/agents/bin/python /opt/agents/agents_sdk.py`],
    ["Node, hard-coded URL, streaming", `${env} node /opt/agents/node_hardcoded.mjs`],
  ];
  const reports: Array<{ agent: string; own: { calls: number; input: number; output: number }; proxy: { calls: number; input: number; output: number } }> = [];
  for (const [agent, command] of agents) {
    await sh(rt, ": > /var/log/agent-playground-llm-calls.jsonl");
    const ran = await sh(rt, command, 180);
    const ownLine = ran.out.trim().split("\n").at(-1) ?? "";
    let own = { calls: 0, input: 0, output: 0 };
    try {
      own = JSON.parse(ownLine.replace(/'/g, '"'));
    } catch {
      log(`${agent}: failed to run: ${(ran.err || ran.out).trim().slice(-300)}`);
    }
    const lines = (await sh(rt, "cat /var/log/agent-playground-llm-calls.jsonl")).out
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { api: string; usage?: { input_tokens: number; output_tokens: number }; status: number });
    const counted = lines.filter((l) => l.api !== "other");
    const proxy = { calls: counted.length, input: counted.reduce((s, l) => s + (l.usage?.input_tokens ?? 0), 0), output: counted.reduce((s, l) => s + (l.usage?.output_tokens ?? 0), 0) };
    const match = own.calls > 0 && own.calls === proxy.calls && own.input === proxy.input && own.output === proxy.output;
    log(`${agent.padEnd(33)} agent says ${JSON.stringify(own)}  proxy counted ${JSON.stringify(proxy)}  ${match ? "MATCH" : "DIFFERENT"}`);
    reports.push({ agent, own, proxy });
  }
  const all = reports.every((r) => r.own.calls > 0 && r.own.calls === r.proxy.calls && r.own.input === r.proxy.input && r.own.output === r.proxy.output);
  console.log(`\nResult: ${all ? "the proxy counted every call of all three agents exactly" : "see the DIFFERENT lines above"}`);
} finally {
  const left = rt ?? (await acct.runta.runtimes.list().catch(() => [])).find((r) => r.name === name);
  await left?.delete().catch(() => {});
  log("agent computer deleted");
}
