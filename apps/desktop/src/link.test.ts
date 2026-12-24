import { describe, expect, it } from "vitest";
import { repoOfLink } from "./link.ts";

describe("the link that opens the app", () => {
  it("names the repo of the website's audit", () => {
    expect(repoOfLink("openmic://audit?repo=virattt%2Fdexter")).toBe("virattt/dexter");
    expect(repoOfLink("openmic://audit?repo=langchain-ai/open_deep_research")).toBe("langchain-ai/open_deep_research");
  });

  it("is ignored when it is anything else", () => {
    for (const link of [
      "",
      "not a link",
      "https://audit?repo=virattt/dexter",
      "openmic://run?repo=virattt/dexter",
      "openmic://audit",
      "openmic://audit?repo=virattt",
      "openmic://audit?repo=../../etc",
      "openmic://audit?repo=virattt/..",
      "openmic://audit?repo=virattt/dexter/../../x",
      "openmic://audit?repo=--upload-pack%3Dx/y%20z",
      "openmic://audit?repo=virattt/dexter;rm",
    ])
      expect(repoOfLink(link), link).toBeUndefined();
  });
});
