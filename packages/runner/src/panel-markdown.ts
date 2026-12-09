// Markdown in the open-mic panel (SPEC §5.10): what Claude Code writes in audit.md, readable in a narrow pane. Headings,
// bullets, numbered items, tables and code blocks; **bold** and `code` styled across line wraps. Pure.
import { bold, tone } from "./style.ts";

interface Word {
  plain: string;
  styled: string;
}

/** A paragraph's words, styled: the bold and code state carries from word to word, so a wrap never breaks a span. */
export function styledWords(text: string): Word[] {
  let code = false;
  let strong = false;
  const out: Word[] = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let plain = "";
    let styled = "";
    let run = "";
    const flush = () => {
      if (!run) return;
      plain += run;
      styled += code ? tone.link(run) : strong ? bold(run) : run;
      run = "";
    };
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === "`") {
        flush();
        code = !code;
      } else if (!code && raw.startsWith("**", i)) {
        flush();
        strong = !strong;
        i++;
      } else run += raw[i];
    }
    flush();
    if (plain) out.push({ plain, styled });
  }
  return out;
}

/** Words in lines of at most `width` visible characters. */
function wrapWords(words: Word[], width: number): string[] {
  const lines: string[] = [];
  let styled = "";
  let size = 0;
  for (const w of words) {
    if (size && size + 1 + w.plain.length > width) {
      lines.push(styled);
      styled = "";
      size = 0;
    }
    styled += (size ? " " : "") + w.styled;
    size += (size ? 1 : 0) + w.plain.length;
  }
  if (styled) lines.push(styled);
  return lines;
}

const paragraph = (text: string, width: number, first: string, rest: string) => wrapWords(styledWords(text), width).map((l, i) => `  ${i ? rest : first}${l}`);

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
const isRule = (row: string[]) => row.every((c) => /^:?-{2,}:?$/.test(c));

/**
 * A table: aligned columns under a header when they fit the width; otherwise one short entry per row, the first column
 * in bold and the rest after it, wrapped (a narrow pane can't hold wide columns).
 */
function table(rows: string[][], width: number): string[] {
  const body = rows.filter((r) => !isRule(r));
  const [head, ...data] = body;
  const plainOf = (c: string) =>
    styledWords(c)
      .map((w) => w.plain)
      .join(" ");
  const styledOf = (c: string) =>
    styledWords(c)
      .map((w) => w.styled)
      .join(" ");
  const columns = Math.max(...body.map((r) => r.length));
  const widths = Array.from({ length: columns }, (_, i) => Math.max(...body.map((r) => plainOf(r[i] ?? "").length)));
  if (widths.reduce((a, b) => a + b, 0) + 3 * (columns - 1) <= width) {
    const line = (r: string[], style: (c: string, i: number) => string) => `  ${r.map((c, i) => style(c, i) + " ".repeat(widths[i] - plainOf(c).length)).join("   ")}`.trimEnd();
    return [
      line(head, (c) => tone.muted(plainOf(c))),
      `  ${tone.line("─".repeat(Math.min(width, widths.reduce((a, b) => a + b, 0) + 3 * (columns - 1))))}`,
      ...data.map((r) => line(r, (c, i) => (i ? styledOf(c) : bold(plainOf(c))))),
    ];
  }
  return data.flatMap((r) => paragraph(`**${plainOf(r[0] ?? "")}** — ${r.slice(1).filter(Boolean).join(" · ")}`, width - 2, tone.muted("• "), "  "));
}

export function renderMarkdown(markdown: string, width: number): string[] {
  const w = width - 4;
  const out: string[] = [""];
  const lines = markdown.split("\n");
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) {
      out.push(`  ${tone.muted(line.length > w ? `${line.slice(0, w - 1)}…` : line)}`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      i--;
      out.push(...table(rows, w));
    } else if (!line.trim()) {
      if (out.at(-1) !== "") out.push("");
    } else if (/^#{1,3}\s/.test(line)) out.push(`  ${tone.brand(bold(line.replace(/^#+\s*/, "").replace(/\*\*/g, "")))}`);
    else if (/^\s*[-*]\s/.test(line)) out.push(...paragraph(line.replace(/^\s*[-*]\s/, ""), w - 2, tone.muted("• "), "  "));
    else if (/^\s*\d+\.\s/.test(line)) {
      const [, n, rest] = /^\s*(\d+)\.\s(.*)$/.exec(line)!;
      out.push(...paragraph(rest, w - 3, tone.muted(`${n}. `), "   "));
    } else out.push(...paragraph(line, w, "", ""));
  }
  return out;
}
