// Rebuilds the recorded run the site plays (site/public/demo/run): the watch page as it is now, and the report's PDF.
//   npm run demo
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import type { WatchRun } from "@open-mic/core";
import { reportPdf } from "../packages/runner/src/report-pdf.ts";

const page = "packages/progress-page";
const out = "site/public/demo/run";
execFileSync("npx", ["vite", "build", "--outDir", `../../${out}`, "--emptyOutDir"], { cwd: page, env: { ...process.env, VITE_DEMO: "1" }, stdio: "inherit" });
const pdf = await reportPdf(JSON.parse(readFileSync(`${page}/src/recordings/booking-safety.json`, "utf8")) as WatchRun);
if (!pdf) throw new Error("the recorded run has no finished test");
writeFileSync(`${out}/report.pdf`, pdf);
