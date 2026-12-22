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
    expect(lines).toContain("delete   the playground computer for booking-safety (open-mic-playground-airline-abc123--booking-safety), and any run in progress on it");
    expect(lines).toContain("delete   the agent computer for booking-safety");
    expect(lines).toContain("remove   the Runta secret open-mic-openai");
    expect(lines).toContain("remove   your Runta sign-in on this machine");
    expect(lines).toContain("close    the Open Mic window");
    expect(lines).toContain("keep     your repo");
  });

  it("warns about fixes that exist only on the playground computer", () => {
    const lines = shutdownSummary(facts({ computers: both, unpushed: [{ playground: "booking-safety", commits: 2 }] })).join("\n");
    expect(lines).toContain("LOST     2 commits of fixes for booking-safety that exist only on its playground computer (not pushed)");
    expect(lines).toContain("LOST     the recorded test conversations");
  });

  it("keeps the shared keys and sign-in while another repo's playground still uses them", () => {
    const lines = shutdownSummary(facts({ computers: both, otherComputers: 2, secrets: ["open-mic-openai"], sshKey: true, signedIn: true })).join("\n");
    expect(lines).toContain("keep     the stored keys and your Runta sign-in: 2 computers of another repo's playground still use them");
    expect(lines).not.toContain("remove");
  });

  it("says so when nothing of this repo is on Runta", () => {
    expect(shutdownSummary(facts({})).join("\n")).toContain("(no computers of this repo are on Runta)");
  });

  it("says it can't tell whether a shut-down playground holds fixes that aren't pushed", () => {
    const lines = shutdownSummary(facts({ computers: [{ name: "pg", role: "playground", playground: "trusted-research" }], unchecked: ["trusted-research"] })).join("\n");
    expect(lines).toContain("UNKNOWN  whether trusted-research has fixes that exist only on its playground computer");
  });
});
