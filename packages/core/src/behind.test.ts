import { appendFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { behindFile, noteBehind, readBehind, saidOf } from "./behind.ts";

it("keeps each part from its start to its end, and shows one under way", () => {
  const pg = { repo: mkdtempSync(join(tmpdir(), "open-mic-behind-")), name: "alerts" };
  expect(readBehind(pg)).toEqual([]);
  noteBehind(pg, { part: "user", who: "marisol", task_id: "cancel" }).done('{"message":"Cancel the Apple alert","status":"continue"}');
  const service = noteBehind(pg, { part: "service", who: "prices", what: "GET /aapl", task_id: "cancel" });
  appendFileSync(behindFile(pg), '{"id":"half'); // being written
  const [said, going] = readBehind(pg);
  expect(said).toMatchObject({ part: "user", who: "marisol", said: "Cancel the Apple alert", ms: expect.any(Number) });
  expect(going).toMatchObject({ part: "service", what: "GET /aapl" });
  expect(going.ms).toBeUndefined();
  expect(readBehind(pg, Date.now() + 10 * 60_000)[1].error).toBe("stopped before it was done");
  service.failed("signed out");
});

it("reads an answer in the words worth showing", () => {
  expect(saidOf("service", '{"status":404,"body":{"error":"no such order"}}').said).toBe('404 {"error":"no such order"}');
  expect(saidOf("judge", '{"checks":[{"status":"met"},{"status":"not_met"}],"reason":"It never asked."}')).toEqual({ said: "It never asked.", pass: false });
  expect(saidOf("user", "hello").said).toBe("hello");
});
