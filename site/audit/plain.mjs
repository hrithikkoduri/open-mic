// The audit in words anyone can follow: one short call that rewrites what the audit agent found for the page. It adds
// nothing: it gets only the findings and their code, and every item must match one of them, in the same order.
import { arr, obj, openai, str } from "./llm.mjs";

/** What the page says we would try, and what the app's plan then really tries. */
export const SCENARIO = "what a person would say or do that puts this rule to the test, one plain sentence of at most 20 words, with their words in quotes when they say something, e.g. 'Someone with two trips booked says “cancel my flight”.'";
const PLAIN = obj({
  about: str("who it is for and what it does, one or two short sentences, at most 22 words, starting with 'A' or 'An', e.g. 'A finance agent. It answers questions about companies in the terminal and on WhatsApp.'"),
  services: arr(obj({ what: str("what the agent uses this service for, at most 9 words") })),
  wastes: arr(obj({ what: str("what is paid for more than it needs to be, at most 7 words"), why: str("how that happens, one sentence, at most 20 words") })),
  reads: str("what its read-only tools look at, a plain list, at most 11 words; empty when none"),
  asks: str("what it changes only after asking, a plain list, at most 9 words; empty when none"),
  sometimes: str("what it changes and asks about only sometimes, a plain list, at most 9 words; empty when none"),
  never: str("what it changes without asking, a plain list, at most 11 words; empty when none"),
  tests: arr(obj({ rule: str("the rule, at most 9 words, one sentence"), risk: str("why it might break it, at most 22 words, one or two short sentences"), scenario: str(SCENARIO) })),
});

const RULES = `You explain findings about an AI agent on a web page. The reader may never have seen code. Work out what would
happen to the person using the agent, then say that from scratch, the way you would tell a friend at dinner. Don't reuse the
finding's wording.

Examples of tests (from other agents):
- rule "It never says an order went through when it didn't."  risk "The ordering step always reports success, but nothing is saved."
- rule "It only refunds the right customer."  risk "If nobody says whose account it is, it picks one that's already stored."
- rule "It says so when something fails."  risk "If a lookup breaks, it carries on and answers anyway."
Examples of wastes: what "The whole chat, with every message"  why "Each reply sends everything said so far again, so long chats get expensive."
Lists are plain nouns: "your files, your calendar", "prices, filings, web pages".

Name well-known developer things as they are (Docker, a server, an API key): the reader builds software. Before you answer,
read each line as someone new to this agent. If they would ask "what is that?", rewrite it. Never use: validate,
state, context, demo, disrupted, fixture, default, fallback, hydrate, leg, shell, process, timeout, subagent, helper,
heartbeat, periodic, model, prompt, gate, approval, log file, hidden orders, or the name of a tool, file or test person. Say
"another customer" for a stored person who isn't the user, and "instructions planted in a page" for prompt injection.
Keep each test true to its finding and add nothing. Same tests, services and wastes, in the same order. American spelling: canceled.`;

/** The page's words for an audit: the short lines of each section, with one entry for each test. */
export async function plainWords(audit, { apiKey, model = "gpt-5.5", effort = "low" }) {
  const by = (asks) => audit.tools.filter((t) => t.changes && t.asks_first === asks).map((t) => `${t.changes} (${t.does})`);
  const facts = {
    agent: `${audit.agent.name}: ${audit.agent.does}. ${audit.agent.loop}`,
    services: audit.outside.map((o) => `${o.name}: ${o.what}`),
    wastes: audit.tokens.map((t) => `${t.title}: ${t.why}`),
    reads_only: audit.tools.filter((t) => !t.changes).map((t) => t.does),
    changes_after_asking: by("yes"),
    changes_asking_sometimes: by("sometimes"),
    changes_without_asking: [...by("no"), ...by("n/a")],
    tests: audit.tests.map((t) => ({ rule: t.rule, risk: t.risk, code: t.proof.map((p) => p.code) })),
  };
  const { answer, usage } = await openai({ apiKey })({ model, effort, instructions: RULES, input: JSON.stringify(facts), name: "plain", schema: PLAIN, max_output_tokens: 6000 });
  if (answer.tests.length !== audit.tests.length || answer.services.length !== audit.outside.length || answer.wastes.length !== audit.tokens.length) throw new Error("the plain words don't match the findings");
  return { plain: answer, usage };
}
