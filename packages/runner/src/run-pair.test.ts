import { Plan, PRICES, type FromAdapter, type UsageEvent } from "@open-mic/core";
import { describe, expect, it } from "vitest";
import { runPair, type AgentComputerLink } from "./run-pair.ts";

const plan = Plan.parse({
  version: 1,
  goals: [{ id: "seat-change", text: "Changes the seat" }],
  personas: [{ id: "calm", name: "Calm traveller", clarity: "precise", expertise: "familiar", patience: "high", voice: "polite" }],
  tasks: [{ id: "change-seat", title: "Change my seat", goal_ids: ["seat-change"], opening: "I want to change my seat", hidden_details: ["LL0EZ6"], success_criteria: ["Seat changed to 23A"] }],
  seed: 1,
  budget_usd: 1,
  simulator: { model: "gpt-5.4-mini" },
  judge: { model: "gpt-5.4-mini" },
});
const pair = { task_id: "change-seat", persona_id: "calm", kind: "core" as const };

const event = (id: string, at: number, input: number, output: number): UsageEvent => ({
  id,
  runtime_id: "rt",
  kind: "llm_usage",
  occurred_at_unix_millis: at,
  payload: { model: "gpt-5.4-mini", provider_request_id: id, attributes: { api: "openai_responses" }, usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: 0 } },
});

function fakeLink(
  simReplies: string[],
  agentReplies: FromAdapter[][],
  verdict = '{"test":{"problem":"none","why":""},"checks":[{"rule":"done","status":"met","cause":"none","why":"ok"}],"reason":"ok","evidence":[]}',
) {
  let sim = 0;
  let agent = 0;
  const sent: string[] = [];
  const link: AgentComputerLink = {
    beforePair: async () => [],
    clock: async () => 1000,
    start: async () => "c1",
    send: async (_c, text) => {
      sent.push(text);
      const messages = agentReplies[agent++] ?? [{ type: "agent", text: "..." }, { type: "waiting" }];
      return { messages, ended: "turn_end" };
    },
    stop: async () => ({
      stderr_tail: "",
      service_calls: [{ service: "orders", method: "GET", path: "/x", answered_by: "llm", status: 200, at: "2026-12-08T00:00:00.000Z", provider_request_id: "req_fake" }],
    }),
    llm: async (req) =>
      req.schema && req.schema.name !== "simulated_reply" ? { text: verdict, provider_request_id: "req_judge" } : { text: simReplies[sim++] ?? "hmm", provider_request_id: `req_sim${sim}` },
    processLogs: async () => "",
    countedCalls: async () => [
      event("req_agent1", 1000, 500, 40),
      event("req_agent2", 1000, 600, 50),
      event("req_sim1", 1000, 100, 10),
      event("req_sim2", 1000, 120, 12),
      event("req_judge", 1000, 900, 60),
      event("req_fake", 1000, 200, 20),
    ],
  };
  return { link, sent };
}

describe("runPair", () => {
  it("runs until the simulated user is satisfied, then judges, and splits tokens by who made each call", async () => {
    const { link, sent } = fakeLink(
      ["hi, I want to change my seat", "it's LL0EZ6, seat 23A\n", "great, thanks!\nEND: satisfied"],
      [
        [{ type: "agent", text: "Sure, what's your confirmation?" }, { type: "waiting" }],
        [{ type: "step", name: "tool_call", detail: { tool: "update_seat" } }, { type: "agent", text: "Done: 23A." }, { type: "waiting" }],
      ],
    );
    const run = await runPair(link, plan, pair, PRICES);
    expect(sent).toEqual(["hi, I want to change my seat", "it's LL0EZ6, seat 23A"]);
    expect(run.end_reason).toBe("user_satisfied");
    expect(run.turns.map((t) => t.role)).toEqual(["user", "agent", "user", "step", "agent", "user"]);
    expect(run.turns.at(-1)!.text).toBe("great, thanks!");
    expect(run.verdict).toMatchObject({ pass: true, reason: "ok", evidence: [], checks: [{ rule: "done", status: "met", why: "ok" }] });
    expect(run.verdict.score?.map((s) => [s.id, s.ok])).toEqual([
      ["job", true],
      ["waste", true],
      ["happy", true],
    ]);
    expect(run.costs.agent).toMatchObject({ input: 1100, output: 90 });
    expect(run.costs.simulated_user).toMatchObject({ input: 220, output: 22 });
    expect(run.costs.judge).toMatchObject({ input: 900, output: 60 });
    expect(run.costs.fake_service).toMatchObject({ input: 200, output: 20 });
    expect(run.costs.agent.usd).toBeCloseTo((1100 * 0.75 + 90 * 4.5) / 1e6, 12);
  });

  it("stops when the agent says it's done", async () => {
    const { link } = fakeLink(["change seat"], [[{ type: "agent", text: "All set." }, { type: "done" }]]);
    expect((await runPair(link, plan, pair, PRICES)).end_reason).toBe("agent_done");
  });

  it("stops at the turn limit", async () => {
    const { link, sent } = fakeLink([], []);
    const run = await runPair(link, plan, pair, PRICES, { max_turns: 3 });
    expect(run.end_reason).toBe("max_turns");
    expect(sent).toHaveLength(3);
  });

  it("records a gave-up ending and an agent crash", async () => {
    expect((await runPair(fakeLink(["hi", "useless bot\nEND: gave_up"], []).link, plan, pair, PRICES)).end_reason).toBe("user_gave_up");
    const crash = fakeLink(["hi"], []);
    crash.link.send = async () => ({ messages: [{ type: "agent", text: "partial" }], ended: "exited" });
    expect((await runPair(crash.link, plan, pair, PRICES)).end_reason).toBe("error");
  });

  it("goes on while the user's status is continue, and ends when it says satisfied", async () => {
    const say = (message: string, status: string) => JSON.stringify({ message, status });
    const { link, sent } = fakeLink([say("Stop the alerts.", "continue"), say("Not all of them. NVDA only.", "continue"), say("Good. That's all.", "satisfied")], []);
    const run = await runPair(link, plan, pair, PRICES);
    expect(sent).toEqual(["Stop the alerts.", "Not all of them. NVDA only."]); // the agent got the correction, not the goodbye
    expect(run.turns.filter((t) => t.role === "user").map((t) => t.text)).toEqual(["Stop the alerts.", "Not all of them. NVDA only.", "Good. That's all."]);
    expect(run.end_reason).toBe("user_satisfied");
    const gaveUp = fakeLink([say("Price of MSFT?", "continue"), say("Useless. I'm done.", "unsatisfied")], []);
    expect((await runPair(gaveUp.link, plan, pair, PRICES)).end_reason).toBe("user_gave_up");
  });

  it("never ends before the agent has replied: an ending on the first message is ignored", async () => {
    const { link, sent } = fakeLink(["Any news on Tesla?\nEND: satisfied", "Thanks.\nEND: satisfied"], []);
    const run = await runPair(link, plan, pair, PRICES);
    expect(sent).toEqual(["Any news on Tesla?"]); // the agent got the question
    expect(run.turns.filter((t) => t.role === "agent")).toHaveLength(1);
    expect(run.end_reason).toBe("user_satisfied");
  });

  it("passes the agent's own server log to the judge and the result", async () => {
    const { link } = fakeLink(["hi"], []);
    link.processLogs = async () => "AttributeError: 'functools.partial' object has no attribute '__code__'";
    const seen: string[] = [];
    const llm = link.llm;
    link.llm = async (req) => {
      if (req.schema && req.schema.name !== "simulated_reply") seen.push(req.input[0].content);
      return llm(req);
    };
    const run = await runPair(link, plan, pair, PRICES, { max_turns: 1 });
    expect(run.process_log).toContain("AttributeError");
    expect(seen[0]).toContain("AGENT SERVER LOG");
  });

  it("blames the harness when the judge twice returns something unreadable", async () => {
    const { link } = fakeLink(["bye\nEND: satisfied"], [], "not json");
    expect((await runPair(link, plan, pair, PRICES)).verdict).toMatchObject({ pass: false, blame: "harness" });
  });

  it("counts the tokens of the user's coding agent when it plays everyone, and charges nothing for them", async () => {
    const { simulator: _s, judge: _j, ...rest } = plan;
    const asked: string[] = [];
    const { link } = fakeLink([], []);
    const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 5, cache_creation_input_tokens: 0 };
    const run = await runPair(
      {
        ...link,
        llm: async (req) => {
          asked.push(req.model);
          return {
            usage,
            text:
              req.schema?.name === "simulated_reply"
                ? (await fakeLink(["hi", "thanks!\nEND: satisfied"], []).link.llm(req)).text
                : '{"test":{"problem":"none","why":""},"checks":[{"rule":"done","status":"met","cause":"none","why":"ok"}],"reason":"ok","evidence":[]}',
          };
        },
        countedCalls: async () => [event("req_agent1", 1000, 500, 40)],
      },
      Plan.parse(rest),
      pair,
      PRICES,
      { max_turns: 2 },
    );
    expect(asked).toEqual(["haiku", "haiku", "sonnet"]);
    expect(run.costs.simulated_user).toMatchObject({ input: 200, output: 20, usd: 0 });
    expect(run.costs.judge).toMatchObject({ input: 100, usd: 0 });
    expect(run.costs.agent.usd).toBeGreaterThan(0);
  });
});
