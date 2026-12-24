import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Plan, PRICES, type PlaygroundRef, type UsageEvent } from "@open-mic/core";
import { PlayersAway } from "@open-mic/runta";
import { describe, expect, it } from "vitest";
import { runRound, type RoundLink } from "./round.ts";
import { pairPath, statePath, writeState } from "./state.ts";

const plan = (budget = 5, runtaSaving = false) =>
  Plan.parse({
    token_saving_check: runtaSaving,
    version: 1,
    goals: [{ id: "g", text: "Goal" }],
    personas: [
      { id: "p1", name: "P1", clarity: "precise", expertise: "familiar", patience: "high", voice: "plain" },
      { id: "p2", name: "P2", clarity: "vague", expertise: "novice", patience: "low", voice: "short" },
    ],
    tasks: ["t1", "t2", "t3"].map((id) => ({ id, title: id, goal_ids: ["g"], opening: "Wants a thing", hidden_details: ["x"], success_criteria: ["done"] })),
    seed: 1,
    fresh_per_round: 2,
    budget_usd: budget,
    simulator: { model: "gpt-5.4-mini" },
    judge: { model: "gpt-5.4-mini" },
  });

/** Each pair: one agent call of 1M input tokens on gpt-5.4-mini ($0.75), simulated user ends at once, judge passes. */
function fakeLink() {
  let n = 0;
  const cut: string[] = [];
  const saving: boolean[] = [];
  const link: RoundLink = {
    beforePair: async () => [],
    clock: async () => 1000,
    start: async () => `c${++n}`,
    send: async () => ({ messages: [{ type: "agent", text: "done" }, { type: "waiting" }], ended: "turn_end" }),
    stop: async () => ({ stderr_tail: "", service_calls: [] }),
    llm: async (req) =>
      req.schema && req.schema.name !== "simulated_reply"
        ? { text: '{"test":{"problem":"none","why":""},"checks":[{"rule":"done","status":"met","cause":"none","why":"ok"}],"reason":"ok","evidence":[]}', provider_request_id: `j${n}` }
        : { text: "hi\nEND: satisfied", provider_request_id: `s${n}` },
    processLogs: async () => "",
    countedCalls: async (): Promise<UsageEvent[]> => [
      {
        id: `a${n}`,
        runtime_id: "rt",
        kind: "llm_usage",
        occurred_at_unix_millis: 1000,
        payload: { model: "gpt-5.4-mini", provider_request_id: `a${n}`, attributes: { api: "openai_responses" }, usage: { input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: 0 } },
      },
    ],
    cutOff: async () => {
      cut.push("cut");
    },
    reopen: async () => {
      cut.push("reopen");
    },
    setTokenSaving: async (on) => {
      saving.push(on);
    },
    // Token saving trims the replayed input from 1,000 to 800 tokens.
    replay: async (ids) =>
      ids.map((id) => ({
        id,
        status: 200,
        model: "gpt-5.4-mini",
        api: "openai_responses",
        usage: { input_tokens: saving.at(-1) ? 800 : 1000, output_tokens: 16, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      })),
  };
  return { link, cut, saving };
}

const repo = () => ({ repo: mkdtempSync(join(tmpdir(), "open-mic-round-")), name: "wrong-booking" });
const state = (r: PlaygroundRef) => JSON.parse(readFileSync(statePath(r), "utf8"));

describe("runRound", () => {
  it("runs the core and fresh pairs, saves each run, and records pass rates and spend", async () => {
    const r = repo();
    const { link } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(), prices: PRICES, link });
    const s = state(r);
    expect(s.status).toBe("fixing");
    expect(s.rounds[0].pairs).toHaveLength(5); // 3 core + 2 fresh
    expect(s.rounds[0].pairs.every((p: { status: string; pass: boolean }) => p.status === "done" && p.pass)).toBe(true);
    expect(s.rounds[0]).toMatchObject({ status: "done", core_pass_rate: 1, fresh_pass_rate: 1 });
    expect(s.budget.spent_usd).toBeCloseTo(3.75, 6);
    const first = s.rounds[0].pairs[0];
    expect(JSON.parse(readFileSync(pairPath(r, 1, first.task_id, first.persona_id), "utf8")).verdict.pass).toBe(true);
  });

  it("runs only max_pairs, core first", async () => {
    const r = repo();
    await runRound({ playground: r, round: 1, plan: plan(), prices: PRICES, link: fakeLink().link, max_pairs: 2 });
    expect(state(r).rounds[0].pairs.map((p: { kind: string }) => p.kind)).toEqual(["core", "core"]);
  });

  it("warns at 80% and, once the budget is spent, cuts the agent computer off and skips the rest", async () => {
    const r = repo();
    const { link, cut } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(1.6), prices: PRICES, link });
    const s = state(r);
    expect(cut).toEqual(["cut"]);
    expect(s.status).toBe("over_budget");
    expect(s.budget.warned).toBe(true);
    expect(s.rounds[0].pairs.filter((p: { status: string }) => p.status === "done")).toHaveLength(3); // 0.75 + 0.75 + 0.75 crosses 1.6
    expect(s.rounds[0].pairs.filter((p: { status: string }) => p.status === "skipped")).toHaveLength(2);
  });

  it("opens the LLM hosts again when the user raised the budget after a cut-off", async () => {
    const r = repo();
    const { link, cut } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(1.6), prices: PRICES, link });
    await runRound({ playground: r, round: 2, plan: plan(20), prices: PRICES, link });
    expect(cut).toEqual(["cut", "reopen"]);
    expect(state(r).rounds[1].status).toBe("done");
  });

  it("the token-saving check replays the last round's agent requests off then on, runs the core pairs with saving on, then turns it off", async () => {
    const r = repo();
    const { link, saving } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(20), prices: PRICES, link });
    await runRound({ playground: r, round: 2, plan: plan(20, true), prices: PRICES, link, token_saving: true });
    const round = state(r).rounds[1];
    expect(round).toMatchObject({ n: 2, token_saving: true, runta_saving: true, status: "done" });
    expect(round.pairs.map((p: { kind: string }) => p.kind)).toEqual(["core", "core", "core"]);
    expect(round.replay).toMatchObject({ calls: 3, failed: 0, input_tokens: { off: 3000, on: 2400 } });
    expect(round.replay.input_usd.on / round.replay.input_usd.off).toBeCloseTo(0.8, 6);
    expect(saving).toEqual([false, true, false]);
  });

  it("the token round on its own runs the core tests once more and leaves Runta's token saving alone", async () => {
    const r = repo();
    const { link, saving } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(20), prices: PRICES, link });
    await runRound({ playground: r, round: 2, plan: plan(20), prices: PRICES, link, token_saving: true });
    const round = state(r).rounds[1];
    expect(round).toMatchObject({ n: 2, token_saving: true, status: "done" });
    expect(round.pairs.map((p: { kind: string }) => p.kind)).toEqual(["core", "core", "core"]);
    expect(round.replay).toBeUndefined();
    expect(round.runta_saving).toBeUndefined();
    expect(saving).toEqual([]);
  });

  it("says which measuring pass is going while the agent's requests are sent again, and stops saying it once the tests start", async () => {
    const r = repo();
    const { link } = fakeLink();
    await runRound({ playground: r, round: 1, plan: plan(20), prices: PRICES, link });
    const seen: unknown[] = [];
    const watched: RoundLink = {
      ...link,
      replay: async (ids) => {
        seen.push(state(r).rounds[1].measuring);
        return link.replay(ids);
      },
    };
    await runRound({ playground: r, round: 2, plan: plan(20, true), prices: PRICES, link: watched, token_saving: true });
    expect(seen).toEqual([
      { pass: "off", requests: 3 },
      { pass: "on", requests: 3 },
    ]);
    expect(state(r).rounds[1].measuring).toBeUndefined();
  });

  it("gives a test that broke on our side one more go, and only then marks it as one that could not run", async () => {
    // The LLM provider fails our own call once (overloaded): the test runs again and counts as usual.
    const once = fakeLink();
    let failures = 1;
    const llm = once.link.llm;
    once.link.llm = async (req) => {
      if (failures-- > 0) throw new Error("harness llm: OpenAI 503: overloaded");
      return llm(req);
    };
    const r1 = repo();
    const done = await runRound({ playground: r1, round: 1, plan: plan(50), prices: PRICES, link: once.link, max_pairs: 1, retry_pause_ms: 0 });
    expect(done.rounds[0].pairs[0]).toMatchObject({ status: "done", pass: true });
    // It keeps failing: the test could not run. That is not a result, so it is left out of the pass rate.
    const always = fakeLink();
    const stopped: string[] = [];
    always.link.llm = async () => {
      throw new Error("harness llm: OpenAI 503: overloaded");
    };
    always.link.stop = async (id) => {
      stopped.push(id);
      return { stderr_tail: "", service_calls: [] };
    };
    const r2 = repo();
    const broke = await runRound({ playground: r2, round: 1, plan: plan(50), prices: PRICES, link: always.link, max_pairs: 1, retry_pause_ms: 0 });
    expect(broke.rounds[0].pairs[0]).toMatchObject({ status: "error", error: "harness llm: OpenAI 503: overloaded" });
    expect(broke.rounds[0].core_pass_rate).toBeUndefined();
    expect(stopped).toHaveLength(2); // each broken try still closed its conversation on the agent computer
  });

  it("stops the round when the coding agent that plays everyone is signed out or out of plan", async () => {
    const pg = repo();
    const { link } = fakeLink();
    let calls = 0;
    const away: RoundLink = {
      ...link,
      llm: async (req) => {
        if (++calls > 3) throw new PlayersAway("Claude Code: You've hit your session limit");
        return link.llm(req);
      },
    };
    await runRound({ playground: pg, round: 1, plan: plan(5), prices: PRICES, link: away, retry_pause_ms: 1 });
    const [r] = state(pg).rounds;
    expect(r.pairs[0].status).toBe("done");
    expect(r.pairs.slice(1).every((p: { status: string; error: string }) => p.status === "error" && /session limit/.test(p.error))).toBe(true);
    expect(calls).toBe(4); // asked once more, not once for every test left
  });

  it("refuses a round that is already committed", async () => {
    const r = repo();
    writeState(r, {
      playground_id: "wrong-booking",
      status: "fixing",
      budget: { limit_usd: 5, spent_usd: 0, warned: false },
      rounds: [{ n: 1, status: "done", started_at: new Date().toISOString(), commit: "abc123", pairs: [], usd: 0 }],
    });
    await expect(runRound({ playground: r, round: 1, plan: plan(), prices: PRICES, link: fakeLink().link })).rejects.toThrow("already committed");
  });
});
