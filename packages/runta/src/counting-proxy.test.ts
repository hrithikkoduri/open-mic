import { normalizeUsage } from "@agent-playground/core";
import { describe, expect, it } from "vitest";
import { countingProxyCommand, proxyLogToEvents } from "./counting-proxy.ts";

describe("countingProxyCommand", () => {
  const cmd = countingProxyCommand(["api.openai.com", "api.anthropic.com"], "/opt/agent-playground/apl-harness.mjs");

  it("removes its old /etc/hosts lines before resolving the real addresses, and adds them back last", () => {
    const removeAt = cmd.indexOf("sed -i '/# agent-playground counting proxy/d' /etc/hosts");
    const resolveAt = cmd.indexOf("U0=$(real_ips api.openai.com)");
    const addAt = cmd.indexOf('echo "127.0.0.1 api.openai.com # agent-playground counting proxy" >> /etc/hosts');
    expect(removeAt).toBeGreaterThanOrEqual(0);
    expect(resolveAt).toBeGreaterThan(removeAt);
    expect(addAt).toBeGreaterThan(resolveAt);
    expect(cmd).toContain('echo "127.0.0.1 api.anthropic.com # agent-playground counting proxy" >> /etc/hosts');
  });

  it("never takes this computer's own address for the real service", () => {
    // seen live: on a second run a stale lookup gave 127.0.0.1, and the proxy forwarded to itself
    expect(cmd.indexOf("ReadEtcHosts=no")).toBeGreaterThanOrEqual(0);
    expect(cmd.indexOf("ReadEtcHosts=no")).toBeLessThan(cmd.indexOf("sed -i '/# agent-playground counting proxy/d' /etc/hosts"));
    expect(cmd).toContain("grep -v '^127\\.'");
    expect(cmd).toContain(`U1=$(real_ips api.anthropic.com) || { echo "can't find the real address of api.anthropic.com (it resolves to this computer)"; exit 1; }`);
    expect(cmd).toContain('{"upstream":{"api.openai.com":[${U0}],"api.anthropic.com":[${U1}]}');
  });

  it("keeps one certificate authority across runs and makes a certificate per host", () => {
    expect(cmd).toContain("if [ ! -f ca.crt ]; then");
    expect(cmd).toContain('-subj "/CN=api.openai.com"');
    expect(cmd).toContain("subjectAltName=DNS:api.anthropic.com");
  });

  it("refuses anything that isn't a plain host name", () => {
    expect(() => countingProxyCommand(["api.openai.com; rm -rf /"], "/x")).toThrow("not a host name");
  });
});

describe("proxyLogToEvents", () => {
  const log = [
    '{"at":"2026-12-08T03:42:29.000Z","host":"api.openai.com","path":"/v1/responses","api":"openai_responses","status":200,"model":"gpt-5.4-mini","provider_request_id":"req_1","usage":{"input_tokens":12,"output_tokens":5,"cache_read_input_tokens":0,"cache_creation_input_tokens":0}}',
    '{"at":"2026-12-08T03:42:30.000Z","host":"api.openai.com","path":"/v1/models","api":"other","status":200}',
    '{"at":"2026-12-08T03:42:31.000Z","host":"api.openai.com","path":"/v1/responses","api":"openai_responses","status":429,"note":"error reply"}',
    "not json",
  ].join("\n");

  it("turns counted calls into usage events and skips the rest", () => {
    const events = proxyLogToEvents(log, "rt1");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ runtime_id: "rt1", occurred_at_unix_millis: Date.parse("2026-12-08T03:42:29.000Z"), payload: { model: "gpt-5.4-mini", provider_request_id: "req_1" } });
  });

  it("produces events core can price, with OpenAI's counting rules", () => {
    expect(normalizeUsage(proxyLogToEvents(log, "rt1")[0]).tokens).toEqual({ input: 12, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0, output: 5 });
  });
});
