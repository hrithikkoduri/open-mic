import type { LlmEndpoint } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { networkPlan } from "./network.ts";

const openai: LlmEndpoint = { name: "openai", kind: "openai", key_env: "OPENAI_API_KEY", models: [] };

describe("networkPlan with a sandbox", () => {
  it("allows an outside provider's host and swaps its key in the header it expects", () => {
    const plan = networkPlan([openai], { openai: "s-ai", sandbox: "s-sbx" }, { mode: "external", host: "api.e2b.dev", env: "E2B_API_KEY", header: "X-API-Key", value_template: "${secret}" });
    expect(plan.allowedHosts).toEqual(["api.openai.com", "api.e2b.dev"]);
    expect(plan.secretRules[1]).toEqual({ secret_id: "s-sbx", egress_rules: [{ host_pattern: "api.e2b.dev", action: "header", name: "X-API-Key", value_template: "${secret}" }] });
  });

  it("allows Runta's API with the user's Runta token for Runta sandboxes", () => {
    const plan = networkPlan([openai], { openai: "s-ai", runta: "s-runta" }, { mode: "runta" });
    expect(plan.allowedHosts).toContain("api.runta.com");
    expect(plan.secretRules[1].secret_id).toBe("s-runta");
  });

  it("says which key is missing", () => {
    expect(() => networkPlan([openai], { openai: "s-ai" }, { mode: "external", host: "api.e2b.dev", env: "E2B_API_KEY", header: "X-API-Key", value_template: "${secret}" })).toThrow(/open-mic keys/);
  });

  it("adds nothing for a local sandbox or none", () => {
    expect(networkPlan([openai], { openai: "s-ai" }, { mode: "local", docker: true }).allowedHosts).toEqual(["api.openai.com"]);
    expect(networkPlan([openai], { openai: "s-ai" }).allowedHosts).toEqual(["api.openai.com"]);
  });
});
