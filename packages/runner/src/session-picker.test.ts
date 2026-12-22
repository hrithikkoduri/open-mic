import type { PlaygroundEntry } from "@open-mic/runta";
import { describe, expect, it } from "vitest";
import { sessionChoices, sessionLines } from "./session-picker.ts";

const entry = (playground: string, extra: Partial<PlaygroundEntry> = {}): PlaygroundEntry => ({
  playground,
  repo_slug: "dexter",
  repo_hash: "aaaaaa",
  runtime_id: `rt-${playground}`,
  computer: `open-mic-playground-dexter-aaaaaa--${playground}`,
  computer_state: "running",
  claude_started: true,
  ...extra,
});
const note = (name: string) => `note for ${name}`;
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
const kinds = (cs: ReturnType<typeof sessionChoices>) => cs.map((c) => (c.kind === "new" ? "new" : `${c.kind}:${c.playground}`));

describe("sessionChoices", () => {
  it("offers only a new session when the repo has no playground", () => {
    expect(kinds(sessionChoices([], [], note))).toEqual(["new"]);
  });

  it("lists every playground once, wherever it is, then a new session", () => {
    const choices = sessionChoices(
      ["trusted-research", "wrong-alert", "draft-only"],
      [entry("trusted-research", { last_activity_ms: 1 }), entry("wrong-alert", { computer_state: "shutdown" }), entry("live", { last_activity_ms: 5 })],
      note,
    );
    expect(kinds(choices)).toEqual(["runta:live", "runta:trusted-research", "wake:wrong-alert", "laptop:draft-only", "new"]);
  });

  it("counts a playground as on the laptop while its Claude Code hasn't moved to Runta", () => {
    expect(kinds(sessionChoices(["setup-only"], [entry("setup-only", { claude_started: false })], note))).toEqual(["laptop:setup-only", "new"]);
  });

  it("keeps a playground found only on Runta (its folder gone from this laptop)", () => {
    expect(kinds(sessionChoices([], [entry("elsewhere")], note))).toEqual(["runta:elsewhere", "new"]);
  });
});

describe("sessionLines", () => {
  it("says where each playground is, aligned by name", () => {
    const lines = sessionLines(sessionChoices(["a-long-name"], [entry("short", { computer_state: "shutdown" })], note)).map(plain);
    expect(lines[0]).toMatch(/^short {8}on Runta, shut down · picking it starts it again/);
    expect(lines[1]).toBe("a-long-name  on your laptop · note for a-long-name");
    expect(lines[2]).toBe("+ Start something new");
  });

  it("shows a playground on Runta with its progress", () => {
    const [line] = sessionLines(sessionChoices([], [entry("trusted-research")], note)).map(plain);
    expect(line).toBe("trusted-research  on Runta · waiting for its first round");
  });

  it("says a suspended playground is asleep and wakes when picked", () => {
    const [line] = sessionLines(sessionChoices([], [entry("trusted-research", { computer_state: "suspended", claude_started: undefined })], note)).map(plain);
    expect(line).toBe("trusted-research  on Runta, asleep · nothing ran for a while; picking it wakes it in a few seconds");
  });

  it("says why Runta shut a playground down, when it says", () => {
    const [line] = sessionLines(sessionChoices([], [entry("trusted-research", { computer_state: "shutdown", stopped_why: "your Runta credit is used up: add credit at https://dashboard.runta.com" })], note)).map(plain);
    expect(line).toBe("trusted-research  on Runta, shut down · your Runta credit is used up: add credit at https://dashboard.runta.com");
  });

  it("lists a finished playground last, after Start something new, with what it found", () => {
    const choices = sessionChoices([], [], note, [{ name: "trusted-research", finished: { finished_at: "2026-12-22T00:00:00Z", rounds: 3, core_pass_rate: 0.91, branch: "open-mic/trusted-research" } }]);
    expect(kinds(choices)).toEqual(["new", "finished:trusted-research"]);
    expect(sessionLines(choices).map(plain)[1]).toBe(
      "trusted-research  finished · 3 rounds, core 91%, fixes on open-mic/trusted-research · report in .open-mic/trusted-research/report.md",
    );
  });
});
