import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readAudit } from "@open-mic/core";
import { bringWebsiteAudit } from "./website-audit.ts";

const audit = {
  version: 1,
  repo: { slug: "virattt/dexter", sha: "534f6be" },
  read_at: "2026-12-24T10:00:00.000Z",
  agent: { name: "Dexter", about: "A finance agent." },
  keys: 0,
  outside: [],
  wastes: [],
  tools: [],
  findings: [{ rule: "It never makes up a number", risk: "Nothing stops it.", proof: [{ file: "src/agent.ts", line: 12 }] }],
};
const folder = () => mkdtempSync(join(tmpdir(), "open-mic-site-"));
const web = (site: () => Response, github: object = { private: false }) => vi.fn(async (url: string | URL | Request) => (String(url).includes("api.github.com") ? Response.json(github) : site()));

describe("an audit from open-mic.dev", () => {
  it("is saved in the agent's folder, once", async () => {
    const dir = folder();
    const fetchFn = web(() => Response.json(audit));
    expect(await bringWebsiteAudit(dir, "virattt/Dexter", { fetchFn })).toBe("brought");
    expect(readAudit(dir)?.findings[0].from).toBe("website");
    expect(await bringWebsiteAudit(dir, "virattt/dexter", { fetchFn })).toBe("none"); // nothing new
  });

  it("is never asked for when the repo is private, or GitHub doesn't say it is public", async () => {
    for (const github of [{ private: true }, {}]) {
      const fetchFn = web(() => Response.json(audit), github);
      expect(await bringWebsiteAudit(folder(), "me/secret", { fetchFn })).toBe("none");
      expect(fetchFn.mock.calls.map(([u]) => new URL(String(u)).host)).toEqual(["api.github.com"]);
    }
  });

  it("is refused when it is another repo's, or not an audit; and says when the site can't be reached", async () => {
    const dir = folder();
    const known = true;
    expect(await bringWebsiteAudit(dir, "someone/else", { known, fetchFn: web(() => Response.json(audit)) })).toBe("none");
    expect(await bringWebsiteAudit(dir, "virattt/dexter", { known, fetchFn: web(() => Response.json({ ...audit, extra: "x" })) })).toBe("unreachable");
    expect(await bringWebsiteAudit(dir, "virattt/dexter", { known, fetchFn: web(() => new Response("", { status: 404 })) })).toBe("none");
    expect(await bringWebsiteAudit(dir, "virattt/dexter", { known, fetchFn: web(() => new Response("", { status: 503 })) })).toBe("unreachable");
    expect(readAudit(dir)).toBeUndefined();
  });
});
