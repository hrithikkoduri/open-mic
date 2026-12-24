import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readActivity, stepLogger, writeActivity } from "./activity.ts";

describe("activity", () => {
  it("keeps what is happening and why", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-activity-"));
    expect(readActivity(repo)).toBeUndefined();
    writeActivity(repo, { now: "Reading your agent", why: "to find what to test" });
    expect(readActivity(repo)).toMatchObject({ now: "Reading your agent", why: "to find what to test" });
  });

  it("fills a checklist in as a job's steps run, each with its reason", () => {
    const repo = mkdtempSync(join(tmpdir(), "open-mic-activity-"));
    const steps = stepLogger(repo, "Moving to Runta", "so it keeps going", { "install Node": "the harness runs on it" });
    steps.log("find or create the playground computer");
    steps.log("install Node");
    expect(readActivity(repo)?.steps).toEqual([
      { label: "find or create the playground computer", at: expect.any(String), done: true },
      { label: "install Node", why: "the harness runs on it", at: expect.any(String), done: false },
    ]);
    steps.finish("Ready");
    expect(readActivity(repo)).toMatchObject({ now: "Ready", steps: [{ done: true }, { done: true }] });
  });
});
