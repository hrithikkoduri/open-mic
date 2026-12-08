// Setting up our token-counting proxy on the agent computer (SPEC §5.5), and reading what it counted.
// The proxy itself is `apl-harness llm-proxy` (packages/harness/src/llm-proxy.ts).
import type { UsageEvent } from "@agent-playground/core";
import { LLM_REQUESTS_FILE } from "@agent-playground/harness";

export const PROXY_DIR = "/opt/agent-playground/proxy";
export const PROXY_LOG = "/var/log/agent-playground-llm-calls.jsonl";
const SYSTEM_BUNDLE = "/etc/ssl/certs/ca-certificates.crt";
const MARK = "# agent-playground counting proxy";

/** So the agent trusts our certificate whatever its language: the system store plus Python's and Node's own settings. */
export const TRUST_ENV: Record<string, string> = { SSL_CERT_FILE: SYSTEM_BUNDLE, REQUESTS_CA_BUNDLE: SYSTEM_BUNDLE, CURL_CA_BUNDLE: SYSTEM_BUNDLE, NODE_EXTRA_CA_CERTS: SYSTEM_BUNDLE };

const HOST = /^[a-z0-9.-]+$/;

/**
 * One shell script that sets up (or resets) the proxy for these hosts. Safe to run twice: it removes its own
 * /etc/hosts lines before resolving the real addresses, and keeps the same certificate authority across runs.
 */
export function countingProxyCommand(hosts: string[], harnessPath: string): string {
  for (const h of hosts) if (!HOST.test(h)) throw new Error(`not a host name: ${h}`);
  const leaf = hosts
    .map(
      (h) => `openssl req -newkey rsa:2048 -nodes -subj "/CN=${h}" -keyout ${h}.key -out ${h}.csr 2>/dev/null
printf "subjectAltName=DNS:${h}" > ${h}.ext
openssl x509 -req -in ${h}.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 -extfile ${h}.ext -out ${h}.crt 2>/dev/null`,
    )
    .join("\n");
  const upstream = hosts.map((h) => `"${h}":[$(getent ahostsv4 ${h} | awk '{print "\\""$1"\\""}' | sort -u | head -3 | paste -sd, -)]`).join(",");
  const certs = hosts.map((h) => `"${h}":["${PROXY_DIR}/${h}.crt","${PROXY_DIR}/${h}.key"]`).join(",");
  return `set -e
sed -i '/${MARK}/d' /etc/hosts
mkdir -p ${PROXY_DIR} && cd ${PROXY_DIR}
if [ ! -f ca.crt ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=agent-playground counting proxy" -keyout ca.key -out ca.crt 2>/dev/null
  cp ca.crt /usr/local/share/ca-certificates/agent-playground-proxy.crt && update-ca-certificates >/dev/null
fi
${leaf}
cat > config.json <<JSON
{"upstream":{${upstream}},"certs":{${certs}},"logFile":"${PROXY_LOG}","requestsFile":"${LLM_REQUESTS_FILE}","port":443}
JSON
touch ${PROXY_LOG}
systemctl stop apl-llm-proxy 2>/dev/null || true
systemctl reset-failed apl-llm-proxy 2>/dev/null || true
systemd-run --unit=apl-llm-proxy --collect node ${harnessPath} llm-proxy --config ${PROXY_DIR}/config.json >/dev/null
for i in $(seq 20); do ss -ltn | grep -q ':443 ' && break; sleep 0.5; done
ss -ltn | grep -q ':443 ' || { journalctl -u apl-llm-proxy --no-pager -n 20; exit 1; }
${hosts.map((h) => `echo "127.0.0.1 ${h} ${MARK}" >> /etc/hosts`).join("\n")}`;
}

interface ProxyLine {
  at: string;
  api: string;
  model?: string;
  provider_request_id?: string;
  usage?: UsageEvent["payload"]["usage"];
}

/** The proxy's log lines as usage events, so core's normalizeUsage, assignUsage and pricing apply unchanged. */
export function proxyLogToEvents(log: string, runtimeId: string): UsageEvent[] {
  return log
    .split("\n")
    .filter(Boolean)
    .flatMap((line, i): UsageEvent[] => {
      let c: ProxyLine;
      try {
        c = JSON.parse(line) as ProxyLine;
      } catch {
        return [];
      }
      if (!c.usage || c.api === "other") return [];
      const at = Date.parse(c.at);
      return [
        {
          id: `proxy-${i}`,
          runtime_id: runtimeId,
          kind: "llm_usage",
          occurred_at_unix_millis: at,
          payload: { model: c.model, provider_request_id: c.provider_request_id, attributes: { api: c.api }, timing: { completed_at_unix_ms: at }, usage: c.usage },
        },
      ];
    });
}
