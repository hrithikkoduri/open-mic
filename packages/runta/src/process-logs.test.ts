import { describe, expect, it } from "vitest";
import { cleanProcessLog } from "./process-logs.ts";

describe("cleanProcessLog", () => {
  it("drops health checks and empty markers, keeps errors", () => {
    const raw = [
      '2026-12-08T05:12:22+0000 runta sh[3794]: INFO:     127.0.0.1:59536 - "GET /health HTTP/1.1" 200 OK',
      '2026-12-08T05:12:22+0000 runta sh[3794]: INFO:     127.0.0.1:59536 - "POST /chatkit HTTP/1.1" 200 OK',
      "2026-12-08T05:12:27+0000 runta sh[3794]: AttributeError: 'functools.partial' object has no attribute '__code__'",
      "-- No entries --",
      "",
    ].join("\n");
    expect(cleanProcessLog(raw).split("\n")).toEqual([
      '2026-12-08T05:12:22+0000 runta sh[3794]: INFO:     127.0.0.1:59536 - "POST /chatkit HTTP/1.1" 200 OK',
      "2026-12-08T05:12:27+0000 runta sh[3794]: AttributeError: 'functools.partial' object has no attribute '__code__'",
    ]);
  });
  it("keeps only the last lines", () => {
    expect(cleanProcessLog(Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n"), 3)).toBe("line 97\nline 98\nline 99");
  });
});
