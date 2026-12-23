// Setting up our token-counting proxy on the agent computer (SPEC §5.5), and reading what it counted.
// The proxy itself is `open-mic-harness llm-proxy` (packages/harness/src/llm-proxy.ts).
import type { UsageEvent } from "@open-mic/core";
import { LLM_REQUESTS_FILE, RUNTA_API_HOST, SANDBOXES_FILE } from "@open-mic/harness";

export const PROXY_DIR = "/opt/open-mic/proxy";
export const PROXY_LOG = "/var/log/open-mic-llm-calls.jsonl";
const SYSTEM_BUNDLE = "/etc/ssl/certs/ca-certificates.crt";
const MARK = "# open-mic counting proxy";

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
  // The real addresses are looked up into shell variables first (U0, U1, …): a failed lookup must stop the script, and
  // one inside the config's heredoc wouldn't.
  const lookups = hosts.map((h, i) => `U${i}=$(real_ips ${h}) || { echo "can't find the real address of ${h} (it resolves to this computer)"; exit 1; }`).join("\n");
  const upstream = hosts.map((h, i) => `"${h}":[\${U${i}}]`).join(",");
  const certs = hosts.map((h) => `"${h}":["${PROXY_DIR}/${h}.crt","${PROXY_DIR}/${h}.key"]`).join(",");
  return `set -e
# systemd-resolved answers from /etc/hosts too and re-reads it at most every two seconds, so right after our lines are
# removed it can still give 127.0.0.1: on a second run the proxy then pointed at itself (seen live, 2026-12-09). It
# stops reading /etc/hosts (programs still do, through the system's own lookup), and a lookup that comes back as this
# computer is never accepted.
if systemctl is-active --quiet systemd-resolved 2>/dev/null && [ ! -f /etc/systemd/resolved.conf.d/open-mic.conf ]; then
  mkdir -p /etc/systemd/resolved.conf.d
  printf '[Resolve]\\nReadEtcHosts=no\\n' > /etc/systemd/resolved.conf.d/open-mic.conf
  systemctl restart systemd-resolved
fi
sed -i '/${MARK}/d' /etc/hosts
mkdir -p ${PROXY_DIR} && cd ${PROXY_DIR}
real_ips() {
  for i in $(seq 8); do
    ips=$(getent ahostsv4 "$1" | awk '{print $1}' | sort -u | grep -v '^127\\.' | head -3 | sed 's/.*/"&"/' | paste -sd, -)
    [ -n "$ips" ] && { echo "$ips"; return 0; }
    sleep 1
  done
  # no answer now: the addresses the last run used, if it had real ones
  ips=$(node -e 'try{const u=require("${PROXY_DIR}/config.json").upstream[process.argv[1]]||[];console.log(u.filter(i=>!i.startsWith("127.")).map(i=>JSON.stringify(i)).join(","))}catch{}' "$1")
  [ -n "$ips" ] && { echo "$ips"; return 0; }
  return 1
}
${lookups}
if [ ! -f ca.crt ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=open-mic counting proxy" -keyout ca.key -out ca.crt 2>/dev/null
  cp ca.crt /usr/local/share/ca-certificates/open-mic-proxy.crt && update-ca-certificates >/dev/null
fi
${leaf}
cat > config.json <<JSON
{"upstream":{${upstream}},"certs":{${certs}},"logFile":"${PROXY_LOG}","requestsFile":"${LLM_REQUESTS_FILE}"${hosts.includes(RUNTA_API_HOST) ? `,"sandboxesFile":"${SANDBOXES_FILE}"` : ""},"port":443}
JSON
touch ${PROXY_LOG}
systemctl stop open-mic-llm-proxy 2>/dev/null || true
systemctl reset-failed open-mic-llm-proxy 2>/dev/null || true
systemd-run --unit=open-mic-llm-proxy --collect node ${harnessPath} llm-proxy --config ${PROXY_DIR}/config.json >/dev/null
for i in $(seq 20); do ss -ltn | grep -q ':443 ' && break; sleep 0.5; done
ss -ltn | grep -q ':443 ' || { journalctl -u open-mic-llm-proxy --no-pager -n 20; exit 1; }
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
