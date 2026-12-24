// The report as a PDF, on white paper: the same words and numbers as the page (progress-page report/Report.tsx), made from
// the same functions (core run-report.ts).
import { readFileSync } from "node:fs";
import { howTested, reportFacts, reportTitle, usd, type ReportFacts, type WatchRun } from "@open-mic/core";

/** The page's own typeface, put inside the bundle by scripts/build.mjs; from source, read from beside this file. */
declare const __REPORT_FONTS__: Record<Weight, string> | undefined;
type Weight = "Regular" | "Medium" | "SemiBold";
const font = (w: Weight): Buffer => (typeof __REPORT_FONTS__ === "undefined" ? readFileSync(new URL(`./fonts/Geist-${w}.ttf`, import.meta.url)) : Buffer.from(__REPORT_FONTS__[w], "base64"));

const INK = "#141414";
const SOFT = "#4d4d4d";
const FAINT = "#7c7c7c";
const LINE = "#dcdcdc";
const PASS = "#1f8a3b";
const FAIL = "#d2382f";
const WARN = "#b26a0b";
/** No joined letters: "fi" drawn as one sign comes out as "f" when the text is copied or searched. */
const LETTERS = { liga: false } as unknown as PDFKit.Mixins.OpenTypeFeatures[];
const MARGIN = 54;
const FOOT = 34;

type Tally = ReportFacts["first"];
const score = (t: Tally) => (t.of ? `${t.ok} of ${t.of}` : "–");
/** What the typeface can draw: an emoji or an unusual sign would come out as an empty box. */
const plain = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, "")
    .trim();

/** What the file is called: "Open Mic report, Airline agent.pdf". */
export const pdfName = (run: WatchRun) => `Open Mic report, ${(run.agent ?? run.repo).replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "agent"}.pdf`;

export async function reportPdf(run: WatchRun): Promise<Buffer | undefined> {
  const f = reportFacts(run);
  if (!f) return undefined;
  const w = run.report;
  const { default: PDFDocument } = await import("pdfkit"); // only when a PDF is asked for: it is large
  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: MARGIN - 6, bottom: MARGIN + 2, left: MARGIN, right: MARGIN },
    bufferPages: true,
    font: font("Regular") as unknown as string,
    info: { Title: `${f.agent}: ${reportTitle(f)}`, Author: "Open Mic" },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res, rej) => doc.on("end", () => res(Buffer.concat(chunks))).on("error", rej));
  for (const x of ["Regular", "Medium", "SemiBold"] as const) doc.registerFont(x, font(x));

  const left = MARGIN;
  const wide = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  /** Starts a new page when the next block doesn't fit whole. */
  const room = (h: number) => {
    if (doc.y + h > bottom()) doc.addPage();
  };
  const set = (weight: Weight, size: number, color: string) => doc.font(weight).fontSize(size).fillColor(color);
  const height = (s: string, weight: Weight, size: number, width: number) => doc.font(weight).fontSize(size).heightOfString(plain(s), { width, lineGap: 2 });
  /** Text at a place; answers its height and leaves doc.y alone. */
  const put = (s: string, x: number, y: number, width: number, weight: Weight, size: number, color: string, align: "left" | "right" | "center" = "left") => {
    const { y: was } = doc;
    set(weight, size, color).text(plain(s), x, y, { width, align, lineGap: 2, features: LETTERS });
    doc.y = was;
    return height(s, weight, size, width);
  };
  const rule = (y: number) =>
    doc
      .moveTo(left, y)
      .lineTo(left + wide, y)
      .lineWidth(0.6)
      .strokeColor(LINE)
      .stroke();
  /** next: the height of the block under it, so a heading never ends a page alone. */
  const heading = (s: string, next: number) => {
    doc.y += 22;
    room(26 + next);
    doc.y += put(s, left, doc.y, wide, "SemiBold", 13.5, INK) + 6;
  };
  const row = (h: number, draw: (y: number) => void) => {
    room(h);
    const y = doc.y;
    rule(y);
    draw(y + 8);
    doc.y = y + h;
  };

  // The result
  put(f.agent, left, MARGIN, wide / 2, "Medium", 10, INK);
  put(f.at ? new Date(f.at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "", left + wide / 2, MARGIN, wide / 2, "Regular", 10, FAINT, "right");
  doc.y = MARGIN + 40;
  doc.y += put(reportTitle(f), left, doc.y, wide, "SemiBold", 27, INK) + 6;
  if (w) doc.y += put(w.summary, left, doc.y, wide * 0.92, "Regular", 12, SOFT);

  // Round by round, and the three numbers beside it
  doc.y += 22;
  room(150);
  const top = doc.y;
  const colW = Math.min(64, (wide * 0.62) / f.rounds.length - 16);
  f.rounds.forEach((r, i) => {
    const x = left + i * (colW + 16);
    const barTop = top + 22;
    const barH = 84;
    put(`${r.passed}/${r.of}`, x, top, colW, "SemiBold", 12, INK, "center");
    const passH = r.of ? (r.passed / r.of) * barH : 0;
    doc.rect(x, barTop, colW, barH).fill("#f6d3d0");
    if (passH) doc.rect(x, barTop + barH - passH, colW, passH).fill(PASS);
    put(r.label, x - 8, barTop + barH + 6, colW + 16, "Regular", 9, FAINT, "center");
  });
  const cost = f.usd_per_conversation;
  const stats: Array<[string, string]> = [
    ["Conversations", String(f.conversations)],
    cost ? ["One conversation costs", `${usd(cost.after)}, was ${usd(cost.before)}`] : ["Spent on testing", usd(f.spent_usd)],
    ["Time", f.minutes < 90 ? `${f.minutes} min` : `${(f.minutes / 60).toFixed(1)} h`],
  ];
  stats.forEach(([label, value], i) => {
    const x = left + wide * 0.68;
    put(label, x, top + i * 40, wide * 0.32, "Regular", 9, FAINT);
    put(value, x, top + 12 + i * 40, wide * 0.32, "SemiBold", 14, INK);
  });
  doc.y = top + 126;

  if (w?.caught.length) {
    // Room for the file names, when there are any.
    const width = w.caught.some((c) => c.file) ? wide - 130 : wide;
    const h = (what: string) => height(what, "Regular", 10.5, width) + 16;
    heading("What the audit caught", h(w.caught[0].what));
    for (const c of w.caught)
      row(h(c.what), (y) => {
        put(c.what, left, y, width, "Regular", 10.5, INK);
        if (c.file) put(c.file.split("/").pop()!, left + wide - 120, y + 1, 120, "Regular", 9, FAINT, "right");
      });
  }

  heading("How it was tested", 40);
  for (const x of howTested(f))
    row(height(x.text, "Regular", 10.5, wide - 190) + 16, (y) => {
      put(x.title, left, y, 180, "Medium", 10.5, INK);
      put(x.text, left + 190, y, wide - 190, "Regular", 10.5, SOFT);
    });

  /** A table of how things did, first round to last. */
  const changes = (name: string, rows: Array<{ text: string; first: Tally; last: Tally }>) => {
    const h = (s: string) => height(s, "Regular", 10.5, wide - 170) + 16;
    heading(name, h(rows[0].text));
    put("First round", left + wide - 150, doc.y - 18, 70, "Regular", 8.5, FAINT, "right");
    put("Last round", left + wide - 70, doc.y - 18, 70, "Regular", 8.5, FAINT, "right");
    for (const r of rows)
      row(h(r.text), (y) => {
        put(r.text, left, y, wide - 170, "Regular", 10.5, INK);
        put(score(r.first), left + wide - 150, y, 70, "Regular", 10.5, FAINT, "right");
        put(score(r.last), left + wide - 70, y, 70, "SemiBold", 10.5, r.last.of && r.last.ok === r.last.of ? PASS : INK, "right");
      });
  };
  if (f.goals.length) changes("What was tested", f.goals);

  if (w?.fixed.length) {
    const half = (wide - 24) / 2;
    const h = (x: (typeof w.fixed)[number]) => height(x.title, "SemiBold", 11.5, wide) + 8 + 12 + Math.max(height(x.was, "Regular", 10, half - 10), height(x.now, "Regular", 10, half - 10)) + 24;
    heading("What was fixed", h(w.fixed[0]));
    for (const x of w.fixed)
      row(h(x), (y) => {
        const at = y + put(x.title, left, y, wide, "SemiBold", 11.5, INK) + 6;
        const tall = 12 + Math.max(height(x.was, "Regular", 10, half - 10), height(x.now, "Regular", 10, half - 10));
        for (const [i, label, words, color] of [
          [0, "Before", x.was, FAIL],
          [1, "Now", x.now, PASS],
        ] as const) {
          const px = left + i * (half + 24);
          doc.rect(px, at, 1.6, tall).fill(color);
          put(label, px + 10, at, half - 10, "Medium", 8.5, color);
          put(words, px + 10, at + 12, half - 10, "Regular", 10, i ? INK : SOFT);
        }
      });
  }
  if (f.measures.length)
    changes(
      "How every test did",
      f.measures.map((m) => ({ text: m.name, first: m.first, last: m.last })),
    );

  if (w?.left.length) {
    const h = (x: (typeof w.left)[number]) => height(x.title, "Medium", 10.5, wide - 14) + height(x.why, "Regular", 10, wide - 14) + 18;
    heading("Still worth doing", h(w.left[0]));
    for (const x of w.left)
      row(h(x), (y) => {
        doc.circle(left + 3, y + 6, 2.4).fill(WARN);
        const at = y + put(x.title, left + 14, y, wide - 14, "Medium", 10.5, INK) + 1;
        put(x.why, left + 14, at, wide - 14, "Regular", 10, SOFT);
      });
  }

  // Every page's foot. The bottom margin goes first: writing inside it would otherwise start a new page.
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    const y = doc.page.height - FOOT;
    set("Regular", 8.5, FAINT).text("Tested with Open Mic on Runta", left, y, { width: wide / 2, lineBreak: false });
    set("Regular", 8.5, FAINT).text(`${i + 1} of ${pages.count}`, left + wide / 2, y, { width: wide / 2, align: "right", lineBreak: false });
    if (i === 0 && f.pr) set("Regular", 8.5, FAINT).text(`Pull request #${f.pr.number}`, left + wide / 2 - 40, y, { width: 90, align: "center", link: f.pr.url, lineBreak: false });
  }
  doc.end();
  return done;
}
