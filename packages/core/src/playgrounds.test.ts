import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listPlaygrounds, nameProblem, planFile, resolvePlayground } from "./playgrounds.ts";

function repoWith(...names: string[]) {
  const repo = mkdtempSync(join(tmpdir(), "apl-pgs-"));
  for (const name of names) {
    mkdirSync(join(repo, ".agent-playground", name), { recursive: true });
    writeFileSync(planFile({ repo, name }), "version: 1\n");
  }
  return repo;
}

describe("playground names", () => {
  it("takes lowercase words joined by single hyphens, up to 30 characters", () => {
    expect(nameProblem("wrong-booking")).toBeUndefined();
    expect(nameProblem("v2")).toBeUndefined();
    for (const bad of ["Wrong", "wrong--booking", "-wrong", "wrong-", "wrong booking", "wrong.booking", "", "a".repeat(31)]) expect(nameProblem(bad)).toBeDefined();
  });
});

describe("listPlaygrounds", () => {
  it("lists folders with a plan, and skips other files and folders", () => {
    const repo = repoWith("wrong-booking", "refunds");
    mkdirSync(join(repo, ".agent-playground", "no-plan-yet"));
    writeFileSync(join(repo, ".agent-playground", "prices.yaml"), "{}\n");
    expect(listPlaygrounds(repo)).toEqual(["refunds", "wrong-booking"]);
    expect(listPlaygrounds(mkdtempSync(join(tmpdir(), "apl-empty-")))).toEqual([]);
  });
});

describe("resolvePlayground", () => {
  it("uses the repo's only playground when none is named", () => {
    const repo = repoWith("wrong-booking");
    expect(resolvePlayground(repo)).toEqual({ repo, name: "wrong-booking" });
  });

  it("says what to do with none or several", () => {
    expect(() => resolvePlayground(repoWith())).toThrow("call start_playground");
    expect(() => resolvePlayground(repoWith("a", "b"))).toThrow("2 playgrounds (a, b): pass playground");
  });

  it("takes a named playground, new or not, but refuses a bad name", () => {
    const repo = repoWith("a", "b");
    expect(resolvePlayground(repo, "c")).toEqual({ repo, name: "c" });
    expect(() => resolvePlayground(repo, "Bad Name")).toThrow("isn't a playground name");
  });
});
