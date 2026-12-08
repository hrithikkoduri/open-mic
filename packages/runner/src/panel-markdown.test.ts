import { describe, expect, it } from "vitest";
import { renderMarkdown, styledWords } from "./panel-markdown.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));

describe("panel markdown", () => {
  it("keeps code and bold styled across words, so a wrap never breaks a span or shows a backtick", () => {
    const words = styledWords("served at `POST /chatkit (main.py:49)` with **two agents**");
    expect(words.map((w) => w.plain)).toEqual(["served", "at", "POST", "/chatkit", "(main.py:49)", "with", "two", "agents"]);
    expect(words.map((w) => w.styled).join(" ")).not.toContain("`");
    expect(plain(renderMarkdown("Runs `uvicorn main:app --port 8000 (README.md:64)` here.", 30))).toEqual(["", "  Runs uvicorn main:app", "  --port 8000 (README.md:64)", "  here."]);
  });

  it("draws a table as aligned columns when it fits, and as one entry per row when it doesn't", () => {
    const md = "| Tool | Returns |\n|---|---|\n| update_seat | one line |\n| cancel_flight | one line |";
    expect(plain(renderMarkdown(md, 60))).toEqual(["", "  Tool            Returns", "  ────────────────────────", "  update_seat     one line", "  cancel_flight   one line"]);
    const wide = "| Tool | Returns | Where |\n|---|---|---|\n| assign_special_service_seat | two sentences | airline/tools.py:293-296 |";
    expect(plain(renderMarkdown(wide, 40))).toEqual(["", "  • assign_special_service_seat — two", "    sentences ·", "    airline/tools.py:293-296"]);
  });

  it("renders headings, bullets, numbered items and code blocks", () => {
    const lines = plain(renderMarkdown("## Risks\n- **One** thing\n1. First\n```\ncode here\n```", 40));
    expect(lines).toEqual(["", "  Risks", "  • One thing", "  1. First", "  code here"]);
  });
});
