import { describe, expect, it } from "vitest";
import { shutdownSummary, type ShutdownFacts } from "./leave.ts";

const facts = (over: Partial<ShutdownFacts>): ShutdownFacts => ({ computers: [], unpushed: [], otherComputers: 0, secrets: [], sshKey: false, signedIn: false, window: false, ...over });
const both = [
  { name: "open-mic-playground-airline-abc123--booking-safety", role: "playground" as const, playground: "booking-safety" },
  { name: "open-mic-agent-airline-abc123--booking-safety", role: "agent" as const, playground: "booking-safety" },
];

describe("shutdownSummary", () => {
  it("says everything it removes, by name, and what stays", () => {
    const lines = shutdownSummary(facts({ computers: both, secrets: ["open-mic-openai", "open-mic-github"], sshKey: true, signedIn: true, window: true })).join("\n");
    expect(lines).toContain("delete   The playground computer for booking-safety, and any run in progress on it (open-mic-playground-airline-abc123--booking-safety)");
    expect(lines).toContain("delete   The agent computer for booking-safety");
    expect(lines).toContain("remove   2 secrets Open Mic stored in your Runta account (open-mic-openai, open-mic-github)");
    expect(lines).toContain("remove   Your Runta sign-in on this computer");
    expect(lines).toContain("close    the Open Mic window");
    expect(lines).toContain("keep     Your repo");
  });

  it("warns about fixes that exist only on the playground computer", () => {
    const lines = shutdownSummary(facts({ computers: both, unpushed: [{ playground: "booking-safety", commits: 2 }] })).join("\n");
    expect(lines).toContain("LOST     2 commits of fixes for booking-safety that exist only on its playground computer");
    expect(lines).toContain("LOST     The recorded test conversations");
  });

  it("keeps the shared keys and sign-in while another repo's playground still uses them", () => {
    const lines = shutdownSummary(facts({ computers: both, otherComputers: 2, secrets: ["open-mic-openai"], sshKey: true, signedIn: true })).join("\n");
    expect(lines).toContain("keep     Your stored keys and Runta sign-in: another repo still uses them (2 computers)");
    expect(lines).not.toContain("remove");
  });

  it("says so when nothing of this repo is on Runta", () => {
    expect(shutdownSummary(facts({})).join("\n")).toContain("(no computers of this repo are on Runta)");
  });

  it("says it can't tell whether a shut-down playground holds fixes that aren't pushed", () => {
    const lines = shutdownSummary(facts({ computers: [{ name: "pg", role: "playground", playground: "trusted-research" }], unchecked: ["trusted-research"] })).join("\n");
    expect(lines).toContain("UNKNOWN  trusted-research may have fixes that exist only on its playground computer");
  });
});
