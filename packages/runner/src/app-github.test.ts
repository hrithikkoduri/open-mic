import { describe, expect, it } from "vitest";
import { mergeRepos } from "./app-github.ts";
import { requestText, withoutWatchLink } from "./pull-request.ts";

describe("the repos to pick from", () => {
  it("puts the newest first and lists a repo both know once", () => {
    const repos = mergeRepos(
      [
        { slug: "maya/old", private: false, pushed_at: "2024-01-01T00:00:00Z" },
        { slug: "maya/agent", private: true, pushed_at: "2026-12-24T00:00:00Z" },
      ],
      [
        { slug: "Maya/Agent", private: true },
        { slug: "acme/bot", private: false },
      ],
    );
    expect(repos.map((r) => r.slug)).toEqual(["maya/agent", "maya/old", "acme/bot"]);
  });
});

describe("the pull request's text", () => {
  it("is the report, with its title as the title", () => {
    const t = requestText("# 12 of 12 tests pass, up from 1\n\nIt changed the wrong booking.\n");
    expect(t.title).toBe("Open Mic: 12 of 12 tests pass, up from 1");
    expect(t.body).toBe("Tested and fixed on [Runta](https://runta.com) against simulated users.\n\nIt changed the wrong booking.\n");
    expect(requestText(undefined).title).toBe("Open Mic: fixes from simulated tests");
  });

  it("never sends the watch page's secret link to someone else's repo", () => {
    const body = "What changed.\nEvery conversation and verdict: https://x.runta.app/?t=abcdefghij0123456789\nDone.";
    expect(withoutWatchLink(body)).toBe("What changed.\nDone.");
  });
});
