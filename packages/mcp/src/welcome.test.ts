import { describe, expect, it } from "vitest";
import { welcomeGuide, type WelcomeFacts } from "./welcome.ts";

const facts = (f: Partial<WelcomeFacts>): WelcomeFacts => ({ repo: "/x/airline", auditDone: false, playgrounds: [], signedIn: false, onPlaygroundComputer: false, ...f });

describe("welcome", () => {
  it("on a fresh repo: what it is, where they are, the steps, and audit first as the recommended start", () => {
    const g = welcomeGuide(facts({})).guide;
    expect(g).toContain("**Agent Playground** tests your AI agent against simulated users");
    expect(g).toContain("You're on **your laptop**, in `airline`. Nothing has run yet.");
    expect(g).toContain("| 3 Sign in + key |");
    expect(g).toContain('"label":"Audit my agent first (Recommended)"');
  });

  it("picks up where the repo is: an audit done, or a playground part-way", () => {
    expect(welcomeGuide(facts({ auditDone: true })).guide).toContain('"label":"Plan the tests (Recommended)"');
    const g = welcomeGuide(facts({ auditDone: true, playgrounds: [{ name: "safe-changes", where: "plan ready, no rounds yet" }] })).guide;
    expect(g).toContain('"label":"Carry on with safe-changes (Recommended)","description":"plan ready, no rounds yet"');
  });

  it("sends Claude Code on the playground computer to the rounds guide", () => {
    expect(welcomeGuide(facts({ onPlaygroundComputer: true })).guide).toMatch("rounds_guide");
  });
});
