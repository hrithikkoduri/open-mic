import { describe, expect, it } from "vitest";
import { classifyTool } from "./tool-outputs.ts";

const tool = (name: string, ...body: string[]) => ["@function_tool", `async def ${name}(ctx, q: str) -> str:`, ...body.map((l) => `    ${l}`), "", "def after():", "    return [1, 2]"].join("\n");
const kind = (source: string, name: string) => classifyTool(source, name)?.kind;

describe("classifyTool", () => {
  it("finds each kind Runta's token saving trims, from the tool's own code", () => {
    expect(kind(tool("pr_diff", 'out = subprocess.run(["git", "diff", "main"], capture_output=True)', "return out.stdout"), "pr_diff")).toBe("git_diff");
    expect(kind(tool("web", "client = TavilyClient()", "return client.search(query=q)"), "web")).toBe("search_results");
    expect(kind(tool("web2", 'return [{"url": r.url, "title": r.title} for r in hits]'), "web2")).toBe("search_results");
    expect(kind(tool("logs", 'return subprocess.check_output(["journalctl", "-n", "500"]).decode()'), "logs")).toBe("log");
    expect(kind(tool("orders", "rows = db.execute(SQL).fetchall()", "return json.dumps(rows)"), "orders")).toBe("json_array");
    expect(kind(tool("users", "return json.dumps([u.dict() for u in users])"), "users")).toBe("json_array");
    expect(kind(tool("api", 'return requests.get(f"https://api.acme.com/items?q={q}").json()'), "api")).toBe("json_array");
  });

  it("calls string returns short text, including multi-line ones and joined lines", () => {
    const source = tool("status", "if q:", '    return f"Flight {q} is on time."', "return (", '    "Line one "', '    "line two"', ")");
    expect(classifyTool(source, "status")).toMatchObject({ kind: "short_text", line: 2, evidence: "returns strings (2 returns)" });
    expect(kind(tool("flights", 'return "Matching flights:\\n" + "\\n".join(lines)'), "flights")).toBe("short_text");
  });

  it("says unknown when the code doesn't show what comes back, and reads only the tool's own body", () => {
    expect(classifyTool(tool("lookup", "result = helper(q)", "return result"), "lookup")).toMatchObject({ kind: "unknown", evidence: "return result" });
    expect(classifyTool(tool("missing"), "nope")).toBeUndefined();
  });
});
