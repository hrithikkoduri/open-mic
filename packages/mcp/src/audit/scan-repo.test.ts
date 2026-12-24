import { describe, expect, it } from "vitest";
import { auditGuide } from "./scan-repo.ts";

describe("how the audit ends", () => {
  it("asks what to test in a chat, and says only that it is done in the app, which shows the findings itself", () => {
    expect(auditGuide(false)).toContain("What should the first playground");
    expect(auditGuide(true)).toContain("Don't list the findings, ask what to test, or start a playground.");
    expect(auditGuide(true)).not.toContain("AskUserQuestion");
    for (const app of [true, false]) expect(auditGuide(app)).toContain("call save_audit");
  });
});
