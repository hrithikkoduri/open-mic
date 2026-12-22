import { describe, expect, it, vi } from "vitest";
import type { FormStep } from "./key-flows.ts";
import { newForm, renderForm, submit, typeInto } from "./panel-form.ts";

const plain = (lines: string[]) => lines.map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));
const step = (over: Partial<FormStep> = {}): FormStep => ({
  id: "login",
  title: "Sign in to Runta",
  about: "Your agent runs on Runta.",
  steps: [{ label: "Sign up", detail: "dashboard.runta.com/login", link: "https://dashboard.runta.com/login" }],
  kept: ["Saved only on this computer."],
  input: "Runta API key",
  page: "https://dashboard.runta.com/login",
  checking: "Checking with Runta…",
  check: async (v) => (v === "rt_good" ? {} : { refused: "Runta didn't accept that key." }),
  save: async () => "Signed in to Runta",
  ...over,
});

describe("the inline YOUR MOVE form", () => {
  it("takes typed and pasted text, strips paste markers, and asks on Enter and Esc", () => {
    const f = newForm("open-mic login", [step()]);
    expect(typeInto(f, "\x1b[200~rt_go\x1b[201~")).toBeUndefined();
    expect(typeInto(f, "od")).toBeUndefined();
    expect(f.value).toBe("rt_good");
    expect(typeInto(f, "\x7f")).toBeUndefined();
    expect(f.value).toBe("rt_goo");
    expect(typeInto(f, "\x1b[A")).toBeUndefined();
    expect(typeInto(f, "\r")).toBe("submit");
    expect(typeInto(f, "\x1b")).toBe("cancel");
  });

  it("opens the key page on an empty Enter, says why a key was refused, and finishes once saved", async () => {
    const f = newForm("open-mic login", [step()]);
    const open = vi.fn(() => true);
    expect(await submit(f, () => undefined, open)).toBe(false);
    expect(open).toHaveBeenCalledWith("https://dashboard.runta.com/login");
    f.value = "rt_bad";
    expect(await submit(f, () => undefined, open)).toBe(false);
    expect(f).toMatchObject({ error: "Runta didn't accept that key.", value: "", at: 0 });
    f.value = "rt_good";
    expect(await submit(f, () => undefined, open)).toBe(true);
    expect(f).toMatchObject({ done: ["Signed in to Runta"], at: 1, value: "" });
  });

  it("shows the key as dots, never the key itself, and where to click for the page", () => {
    const f = newForm("open-mic login", [step()]);
    f.value = "rt_secret";
    const r = renderForm(f, 70, 0, false);
    const text = plain(r.lines).join("\n");
    expect(text).not.toContain("rt_secret");
    expect(text).toContain("Runta API key  •••••••••");
    expect(plain(r.lines)[r.pageRow!]).toContain("dashboard.runta.com/login");
  });
});
