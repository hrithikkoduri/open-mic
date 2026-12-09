import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { startPlayground } from "./playground-tools.ts";

const repo = () => mkdtempSync(join(tmpdir(), "open-mic-start-"));

describe("start_playground", () => {
  it("makes the playground's folder and returns the full guide, named for it, with the user's goal", () => {
    const r = repo();
    const result = startPlayground(r, "wrong-booking", "never change the wrong booking");
    expect(existsSync(join(r, ".open-mic", "wrong-booking"))).toBe(true);
    expect(result).toMatchObject({ ok: true, playground: "wrong-booking", exists: false });
    const guide = (result as { guide: string }).guide;
    expect(guide).toContain('playground: "wrong-booking"');
    expect(guide).toContain("never change the wrong booking");
    expect(guide).toContain("## 1. Read the agent");
    expect(guide).toContain(".open-mic/wrong-booking/plan.yaml");
    expect(guide).toContain("open-mic connect wrong-booking");
  });

  it("reuses the repo's open-mic.yaml when another playground wrote it", () => {
    const r = repo();
    writeFileSync(join(r, "open-mic.yaml"), "adapter: x\n");
    const guide = (startPlayground(r, "refunds") as { guide: string }).guide;
    expect(guide).toContain("already set up");
    expect(guide).not.toContain("## 1. Read the agent");
  });

  it("says when the playground already has a plan, and lists the others", () => {
    const r = repo();
    for (const n of ["wrong-booking", "refunds"]) {
      mkdirSync(join(r, ".open-mic", n), { recursive: true });
      writeFileSync(join(r, ".open-mic", n, "plan.yaml"), "version: 1\n");
    }
    expect(startPlayground(r, "wrong-booking")).toMatchObject({ ok: true, exists: true, other_playgrounds: ["refunds"], plan_problem: expect.any(String) });
  });

  it("refuses a bad name", () => {
    expect(startPlayground(repo(), "Wrong Booking")).toMatchObject({ ok: false, error: expect.stringContaining("isn't a playground name") });
  });
});
