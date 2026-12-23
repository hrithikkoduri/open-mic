import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stateDir } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { finishedRecord } from "./finish.ts";

const round = (n: number, core: number) => ({ n, status: "done", started_at: "2026-12-10T00:00:00Z", pairs: [], core_pass_rate: core });

describe("finishedRecord", () => {
  it("records the rounds, the last core pass rate and the branch the fixes came home on", () => {
    const pg = { repo: mkdtempSync(join(tmpdir(), "open-mic-finish-")), name: "trusted-research" };
    mkdirSync(stateDir(pg), { recursive: true });
    const state = { playground_id: "x", status: "done", budget: { limit_usd: 40, spent_usd: 6.85 }, rounds: [round(1, 0.5), round(2, 0.75), round(3, 0.91)] };
    writeFileSync(join(stateDir(pg), "state.json"), JSON.stringify(state));
    expect(finishedRecord(pg, "open-mic/trusted-research", new Date("2026-12-22T00:00:00Z"))).toEqual({
      finished_at: "2026-12-22T00:00:00.000Z",
      rounds: 3,
      core_pass_rate: 0.91,
      branch: "open-mic/trusted-research",
      report: false,
    });
  });

  it("records no rounds for a playground that never ran one", () => {
    const pg = { repo: mkdtempSync(join(tmpdir(), "open-mic-finish-")), name: "draft" };
    expect(finishedRecord(pg, undefined, new Date("2026-12-22T00:00:00Z"))).toEqual({ finished_at: "2026-12-22T00:00:00.000Z", rounds: 0, report: false });
  });
});
