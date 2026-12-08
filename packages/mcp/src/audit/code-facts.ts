// The zero-signup audit's code facts (SPEC §5.7): what the agent is made of, read from its code with no account and
// no network. Claude Code reads the code too; these are the facts it checks its reading against.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { committableFiles } from "./secrets.ts";

const CODE = /\.(py|ts|tsx|js|mjs|cjs|jsx|go|rb|java|kt|rs)$/;
const SKIP = /(^|\/)(node_modules|\.venv|venv|dist|build|\.next|vendor|__pycache__)\//;

const SDKS: Array<[string, RegExp]> = [
  ["OpenAI Agents SDK", /^\s*from\s+agents\b|^\s*import\s+agents\b|from\s+['"]@openai\/agents['"]/m],
  ["OpenAI SDK", /^\s*(?:from\s+openai\b|import\s+openai\b)|from\s+['"]openai['"]|require\(['"]openai['"]\)/m],
  ["Anthropic SDK", /^\s*(?:from\s+anthropic\b|import\s+anthropic\b)|from\s+['"]@anthropic-ai\/sdk['"]/m],
  ["Claude Agent SDK", /claude_agent_sdk|@anthropic-ai\/claude-agent-sdk/],
  ["LangChain", /^\s*(?:from|import)\s+langchain\w*|from\s+['"]@?langchain/m],
  ["LangGraph", /^\s*(?:from|import)\s+langgraph|from\s+['"]@langchain\/langgraph/m],
  ["Vercel AI SDK", /from\s+['"]ai['"]|from\s+['"]@ai-sdk\//],
  ["LiteLLM", /^\s*(?:from|import)\s+litellm/m],
  ["smolagents", /^\s*(?:from|import)\s+smolagents/m],
  ["CrewAI", /^\s*(?:from|import)\s+crewai/m],
  ["LlamaIndex", /^\s*(?:from|import)\s+llama_index/m],
  ["Google Gen AI SDK", /^\s*(?:from|import)\s+google\.(?:genai|generativeai)|from\s+['"]@google\/genai['"]/m],
];

const MODEL = /["'`]((?:gpt-[0-9][\w.-]*|o[1-9](?:-mini|-pro)?(?:-[\w.]+)?|claude-[\w.-]+|gemini-[\w.-]+|mistral-[\w.-]+|llama-?[0-9][\w.-]*))["'`]/g;
const ENV_READ =
  /os\.environ(?:\.get)?\(\s*["'](\w+)["']|os\.environ\[\s*["'](\w+)["']\s*\]|os\.getenv\(\s*["'](\w+)["']|process\.env\.(\w+)|process\.env\[\s*["'](\w+)["']\s*\]|ENV\[\s*["'](\w+)["']\s*\]/g;
const URL_HOST = /https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?::\d+)?/gi;
/** A tool decorator, then its function (the decorator's arguments can span lines). */
const TOOL = /@(?:function_tool|tool)\b[\s\S]{0,600}?\bdef\s+(\w+)/g;
/** Comment lines: a URL there is a link, not a call. */
const COMMENT = /^\s*(?:\/\/|#|\*|\/\*)/;

export const LLM_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "api.mistral.ai",
  "api.groq.com",
  "openrouter.ai",
  "api.together.xyz",
  "api.deepseek.com",
  "api.cohere.ai",
  "api.cohere.com",
]);
/** Hosts that are links, not calls: docs, licences, schemas, badges. */
const NOT_CALLS =
  /(^|\.)(github\.com|githubusercontent\.com|shields\.io|w3\.org|schema\.org|python\.org|npmjs\.com|readthedocs\.io|example\.com|example\.org|opensource\.org|mozilla\.org|wikipedia\.org|json-schema\.org)$/;

export interface CodeFacts {
  code_files: number;
  sdks: string[];
  models: string[];
  env_reads: string[];
  /** LLM provider hosts named in the code. */
  llm_hosts: string[];
  /** Other hosts the code names, with the files naming them: the agent's outside services, and its risky egress. */
  other_hosts: Array<{ host: string; files: string[] }>;
  tools: Array<{ name: string; file: string }>;
  entry_points: string[];
}

const ENTRY: Array<[string, RegExp]> = [
  ["python main", /if\s+__name__\s*==\s*["']__main__["']/],
  ["FastAPI app", /FastAPI\s*\(/],
  ["Flask app", /Flask\s*\(\s*__name__/],
  ["uvicorn server", /uvicorn\.run\s*\(/],
  ["Express server", /express\s*\(\s*\)/],
  ["Node HTTP server", /createServer\s*\(/],
];

export function codeFacts(repo: string): CodeFacts {
  const files = committableFiles(repo).filter((f) => !SKIP.test(f));
  const code = files.filter((f) => CODE.test(f));
  const sdks = new Set<string>();
  const models = new Set<string>();
  const env = new Set<string>();
  const llm = new Set<string>();
  const hosts = new Map<string, Set<string>>();
  const tools: CodeFacts["tools"] = [];
  const entry = new Set<string>();
  for (const file of code) {
    let text: string;
    try {
      if (statSync(join(repo, file)).size > 1_000_000) continue;
      text = readFileSync(join(repo, file), "utf8");
    } catch {
      continue;
    }
    for (const [name, re] of SDKS) if (re.test(text)) sdks.add(name);
    for (const m of text.matchAll(MODEL)) models.add(m[1]);
    for (const m of text.matchAll(ENV_READ)) env.add(m.slice(1).find(Boolean)!);
    const calls = text
      .split("\n")
      .filter((l) => !COMMENT.test(l))
      .join("\n");
    for (const m of calls.matchAll(URL_HOST)) {
      const host = m[1].toLowerCase();
      if (LLM_HOSTS.has(host)) llm.add(host);
      else if (!NOT_CALLS.test(host) && !/^(localhost|127\.)/.test(host)) hosts.set(host, (hosts.get(host) ?? new Set()).add(file));
    }
    for (const m of text.matchAll(TOOL)) tools.push({ name: m[1], file });
    for (const [name, re] of ENTRY) if (re.test(text)) entry.add(`${name}: ${file}`);
  }
  for (const f of files) {
    if (/(^|\/)package\.json$/.test(f)) {
      try {
        const scripts = Object.keys((JSON.parse(readFileSync(join(repo, f), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {}).filter((s) => ["start", "dev", "serve"].includes(s));
        for (const s of scripts) entry.add(`npm run ${s}: ${f}`);
      } catch {
        // not valid JSON
      }
    }
    if (/(^|\/)(Dockerfile|docker-compose\.ya?ml|compose\.ya?ml)$/.test(f)) entry.add(`container: ${f}`);
  }
  const sorted = (s: Set<string>) => [...s].sort();
  return {
    code_files: code.length,
    sdks: sorted(sdks),
    models: sorted(models),
    env_reads: sorted(env),
    llm_hosts: sorted(llm),
    other_hosts: [...hosts].map(([host, f]) => ({ host, files: [...f].sort() })).sort((a, b) => a.host.localeCompare(b.host)),
    tools,
    entry_points: sorted(entry),
  };
}
