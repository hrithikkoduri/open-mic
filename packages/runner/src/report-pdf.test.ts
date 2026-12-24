import { readFileSync } from "node:fs";
import type { WatchRun } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { pdfName, reportPdf } from "./report-pdf.ts";

const run = JSON.parse(readFileSync(new URL("../../progress-page/src/recordings/booking-safety.json", import.meta.url), "utf8")) as WatchRun;
const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;

describe("the report as a PDF", () => {
  it("is a real PDF of a few pages, titled with the result", async () => {
    const pdf = (await reportPdf(run))!;
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages(pdf)).toBe(3);
  });

  it("still works without the coding agent's words, and is not made before a test has finished", async () => {
    expect((await reportPdf({ ...run, report: undefined }))!.length).toBeGreaterThan(5000);
    expect(await reportPdf({ ...run, rounds: [] })).toBeUndefined();
  });

  it("has a name a file can have", () => {
    expect(pdfName({ ...run, agent: 'My/agent: "v2"' })).toBe("Open Mic report, Myagent v2.pdf");
  });
});
