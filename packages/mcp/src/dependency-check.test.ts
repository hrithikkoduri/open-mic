import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dependencyWarnings } from "./dependency-check.ts";

describe("dependencyWarnings", () => {
  it("flags unpinned Python requirements and a package.json without a lockfile", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-deps-"));
    mkdirSync(join(repo, "python-backend"));
    writeFileSync(join(repo, "python-backend", "requirements.txt"), "openai-agents\nfastapi==0.115.0\n# comment\n-r base.txt\n");
    mkdirSync(join(repo, "ui"));
    writeFileSync(join(repo, "ui", "package.json"), "{}");
    const w = dependencyWarnings(repo);
    expect(w).toContainEqual(expect.stringMatching(/^python-backend\/requirements\.txt: 1 package\(s\) without an exact version \(openai-agents\)/));
    expect(w).toContainEqual(expect.stringMatching(/^ui\/package\.json: no lockfile/));
  });
  it("is quiet when everything is pinned", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-deps-"));
    writeFileSync(join(repo, "requirements.txt"), "openai-agents==0.26.2\n");
    writeFileSync(join(repo, "package.json"), "{}");
    writeFileSync(join(repo, "package-lock.json"), "{}");
    expect(dependencyWarnings(repo)).toEqual([]);
  });
});
