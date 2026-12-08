// The token-waste part of the audit when there's no trace (SPEC §5.7): what each tool returns, read from its code. Runta's
// token saving trims four kinds of tool output (big JSON arrays, logs, search results, git diffs); a tool whose code
// returns one of them is where saving can come from. No sizes: those need real conversations, which the playground's
// replay measures exactly. Python tools (the ones code-facts finds).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TrimKind } from "./trace.ts";

export type OutputKind = TrimKind | "short_text" | "unknown";

export interface ToolOutput {
  name: string;
  file: string;
  line: number;
  kind: OutputKind;
  /** The line that shows it, or why it's unknown. */
  evidence: string;
}

/** Most telling first: a tool that runs `git diff` and returns JSON is a diff tool. */
const SIGNS: Array<[TrimKind, RegExp]> = [
  ["git_diff", /\bgit\b[^\n]{0,60}\b(?:diff|show|log\s+-p)\b|\.get_diff\(|unified_diff\(|\bdifflib\b|\.diff\(/],
  [
    "search_results",
    /\b(?:tavily|serpapi|serper|duckduckgo|DDGS|exa\.search|brave_search|bing_search|customsearch|search_results)\b|\.search\(\s*(?:query|q)\b|["'](?:url|link)["'][^\n]{0,80}["'](?:title|snippet)["']/i,
  ],
  ["log", /\bsubprocess\.(?:run|check_output|Popen)\b|\bjournalctl\b|\b(?:docker|kubectl)\s+logs\b|\bfilter_log_events\b|\bget_log_events\b|open\([^\n)]*\.log["']|\btail\s+-n\b/],
  [
    "json_array",
    /json\.dumps\(\s*(?:\[|[a-z_]*(?:s|list|items|rows|results|records)\b)|\.fetchall\(\)|to_dict\(\s*(?:orient\s*=\s*)?["']records["']|return\s+\[[^\]\n]|return\s+[a-z_]*(?:list|items|rows|results|records)\b|\.json\(\)/,
  ],
];

/** A function's body: the lines after `def` indented deeper than it. */
function body(lines: string[], defLine: number): string[] {
  const indent = lines[defLine].search(/\S/);
  const out: string[] = [];
  for (let i = defLine + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() && l.search(/\S/) <= indent && !/^\s*\)/.test(l)) break;
    out.push(l);
  }
  return out;
}

export function classifyTool(source: string, name: string): Omit<ToolOutput, "file"> | undefined {
  const lines = source.split("\n");
  const defLine = lines.findIndex((l) => new RegExp(`^\\s*(?:async\\s+)?def\\s+${name}\\s*\\(`).test(l));
  if (defLine < 0) return undefined;
  const code = body(lines, defLine).filter((l) => !/^\s*#/.test(l));
  for (const [kind, re] of SIGNS) {
    const hit = code.find((l) => re.test(l));
    if (hit) return { name, line: defLine + 1, kind, evidence: hit.trim().slice(0, 160) };
  }
  // Every return is a literal string, an f-string, or a parenthesised run of them: short text.
  const returns = code.map((l, i) => ({ l: l.trim(), i })).filter(({ l }) => /^return\b/.test(l));
  const literal = /^return\s*(?:\(\s*$|f?["']|["']\s*\+|f?["'][^\n]*\.join\()/;
  if (returns.length && returns.every(({ l }) => literal.test(l) || /^return\s+".*"\s*\+\s*"\\n"\.join\(/.test(l)))
    return { name, line: defLine + 1, kind: "short_text", evidence: `returns ${returns.length === 1 ? "a string" : `strings (${returns.length} returns)`}` };
  return { name, line: defLine + 1, kind: "unknown", evidence: returns[0]?.l.slice(0, 160) ?? "no return statement found" };
}

export function toolOutputs(repo: string, tools: Array<{ name: string; file: string }>): ToolOutput[] {
  const sources = new Map<string, string>();
  const out: ToolOutput[] = [];
  for (const { name, file } of tools) {
    if (!sources.has(file)) sources.set(file, readFileSync(join(repo, file), "utf8"));
    const found = classifyTool(sources.get(file)!, name);
    if (found) out.push({ ...found, file });
  }
  return out;
}
