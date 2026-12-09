// Token waste, found in what the agent really sent. The counting proxy keeps every LLM request the agent makes; this
// reads a round's requests, conversation by conversation, and names what is paid for again and again without need:
// an opening that is never cached or that keeps changing, big tool results carried through every later call, tools
// that are offered and never used, the same call made twice. It runs on the agent computer, so no request leaves it.
// Sizes are estimates (four characters to a token): good for ranking, not for billing.
import type { SavedRequest } from "./llm-proxy.ts";

export interface WasteConversation {
  /** Which test this was. */
  key: string;
  /** The agent's LLM requests in this conversation, in order. */
  ids: string[];
  /** What the provider counted for the whole conversation, when known: all input tokens, and those read from cache. */
  sent?: number;
  cached?: number;
}

export interface WasteFinding {
  kind: "prompt_changes" | "prompt_differs_per_user" | "nothing_cached" | "history_not_cached" | "little_cached" | "big_tool_results" | "unused_tools" | "repeated_calls";
  /** What is wasted, in one plain sentence. */
  title: string;
  /** What shows it, from the requests themselves. */
  evidence: string[];
  /** About how many input tokens a conversation pays full price for because of it. */
  tokens_per_conversation: number;
  /** What to change in the agent. */
  fix: string;
  /** Whether the fix leaves what the agent says and does untouched. A fix that isn't safe needs the user's yes. */
  safe: boolean;
}

export interface WasteReport {
  conversations: number;
  calls: number;
  calls_per_conversation: number;
  /** The opening every call starts with: the instructions and the tool list. */
  opening_tokens: number;
  tokens_per_call: number;
  /** The share of input the provider read from cache, 0 to 1, when the counts were given. */
  cached_share?: number;
  findings: WasteFinding[];
}

/** Characters to tokens, roughly. */
const tok = (chars: number) => Math.ceil(chars / 4);
const est = (text: string) => tok(text.length);
const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

interface Call {
  /** Anthropic marks what to cache in the request; OpenAI-style providers cache by themselves. */
  marked: boolean;
  system: string;
  tools: Array<{ name: string; text: string }>;
  marks: { opening: number; history: number };
  called: Array<{ id: string; name: string; args: string }>;
  results: Array<{ id: string; text: string }>;
  history: number;
}

type Json = Record<string, unknown>;
const list = (x: unknown): Json[] => (Array.isArray(x) ? (x.filter((i) => i && typeof i === "object") as Json[]) : []);
const text = (x: unknown): string => (typeof x === "string" ? x : x === undefined || x === null ? "" : JSON.stringify(x));
const partsText = (x: unknown): string =>
  typeof x === "string"
    ? x
    : list(x)
        .map((p) => text(p.text ?? p.content ?? p.output ?? ""))
        .join("\n");

/** One request, whichever of the three wire formats it is in, as the parts that matter here. */
export function readCall(api: string, body: string): Call | undefined {
  let b: Json;
  try {
    b = JSON.parse(body) as Json;
  } catch {
    return undefined;
  }
  const call: Call = { marked: api === "anthropic_messages", system: "", tools: [], marks: { opening: 0, history: 0 }, called: [], results: [], history: 0 };
  const mark = (x: Json, where: "opening" | "history") => {
    if (x.cache_control) call.marks[where]++;
  };
  if (api === "anthropic_messages") {
    call.system = partsText(b.system);
    for (const s of list(b.system)) mark(s, "opening");
    for (const t of list(b.tools)) {
      call.tools.push({ name: text(t.name), text: JSON.stringify(t) });
      mark(t, "opening");
    }
    for (const m of list(b.messages)) {
      call.history += text(m.content).length;
      for (const p of list(m.content)) {
        mark(p, "history");
        if (p.type === "tool_use") call.called.push({ id: text(p.id), name: text(p.name), args: text(p.input) });
        if (p.type === "tool_result") call.results.push({ id: text(p.tool_use_id), text: partsText(p.content) });
      }
    }
  } else if (api === "openai_responses") {
    call.system = text(b.instructions);
    for (const t of list(b.tools)) call.tools.push({ name: text(t.name ?? t.type), text: JSON.stringify(t) });
    for (const m of typeof b.input === "string" ? [] : list(b.input)) {
      call.history += text(m.content ?? m.output ?? m.arguments).length;
      if (m.role === "system" || m.role === "developer") call.system += partsText(m.content);
      if (m.type === "function_call") call.called.push({ id: text(m.call_id), name: text(m.name), args: text(m.arguments) });
      if (m.type === "function_call_output") call.results.push({ id: text(m.call_id), text: partsText(m.output) });
    }
  } else if (api === "openai_chat") {
    for (const t of list(b.tools)) call.tools.push({ name: text((t.function as Json | undefined)?.name ?? t.name), text: JSON.stringify(t) });
    for (const m of list(b.messages)) {
      if (m.role === "system" || m.role === "developer") {
        call.system += partsText(m.content);
        continue;
      }
      call.history += text(m.content).length;
      for (const c of list(m.tool_calls)) call.called.push({ id: text(c.id), name: text((c.function as Json | undefined)?.name), args: text((c.function as Json | undefined)?.arguments) });
      if (m.role === "tool") call.results.push({ id: text(m.tool_call_id), text: partsText(m.content) });
    }
  } else return undefined;
  return call;
}

/** Two versions of a prompt that are the same but for a small part in the middle: where they part, and the two parts. */
function smallChange(a: string, b: string): { at: number; was: string; now: string } | undefined {
  if (a === b) return undefined;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const longest = Math.max(a.length, b.length);
  // Mostly the same text: a clock, a counter, a name. Two different prompts (two agents handing over) are not a change.
  if (start + end < longest * 0.9) return undefined;
  return { at: start, was: a.slice(start, a.length - end), now: b.slice(start, b.length - end) };
}

const opening = (c: Call) => c.system.length + c.tools.reduce((sum, t) => sum + t.text.length, 0);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function findWaste(saved: Map<string, SavedRequest>, conversations: WasteConversation[]): WasteReport {
  const talks = conversations
    .map((c) => ({ ...c, calls: c.ids.flatMap((id) => (saved.has(id) ? [readCall(saved.get(id)!.api, saved.get(id)!.body)] : [])).filter((x): x is Call => Boolean(x)) }))
    .filter((c) => c.calls.length > 0);
  const calls = talks.flatMap((c) => c.calls);
  const perTalk = mean(talks.map((c) => c.calls.length));
  const openingTokens = Math.round(mean(calls.map((c) => tok(opening(c)))));
  const sent = talks.reduce((sum, c) => sum + (c.sent ?? 0), 0);
  const cachedShare = sent ? talks.reduce((sum, c) => sum + (c.cached ?? 0), 0) / sent : undefined;
  const findings: WasteFinding[] = [];

  // What the provider really charged in full, a conversation: no finding about caching can cost more than that.
  const fullPrice = sent ? (sent - talks.reduce((sum, c) => sum + (c.cached ?? 0), 0)) / talks.length : Number.POSITIVE_INFINITY;
  const capped = (tokens: number) => Math.round(Math.min(tokens, fullPrice));
  type Change = { change: NonNullable<ReturnType<typeof smallChange>>; call: Call };
  const real = (x: { change: ReturnType<typeof smallChange>; call: Call }): x is Change => Boolean(x.change);

  // A part of the instructions that changes from call to call inside one conversation: nothing after it (the rest of
  // the instructions, the whole conversation so far) can come from the cache.
  const within = talks
    .flatMap((c) => c.calls.slice(1).flatMap((call, i) => (c.calls[i].tools.length === call.tools.length ? [{ change: smallChange(c.calls[i].system, call.system), call }] : [])))
    .filter(real);
  if (within.length) {
    const first = within.reduce((a, b) => (a.change.at <= b.change.at ? a : b));
    const lost = tok(Math.max(0, first.call.system.length - first.change.at) + mean(calls.map((c) => c.history)));
    findings.push({
      kind: "prompt_changes",
      title: "A small part of the instructions changes between calls, so everything after it is sent at full price every time",
      evidence: [
        `At character ${first.change.at} of the instructions: ${JSON.stringify(short(first.change.was))} became ${JSON.stringify(short(first.change.now))}`,
        `Seen ${plural(within.length, "time")} across ${plural(calls.length, "call")}; the rest of the instructions and the conversation so far, about ${lost.toLocaleString("en-US")} tokens, come after it`,
      ],
      tokens_per_conversation: capped(lost * Math.max(1, perTalk - 1) * 0.9),
      fix: "Keep what changes (the time, a counter, the user's state) out of the instructions: put it in the newest message instead, after everything that stays the same. The model sees the same information; only its place moves.",
      safe: true,
    });
  }
  // Something that belongs to one conversation (this user's memory, their name) in the middle of the instructions:
  // what follows it is cached anew for every conversation instead of shared between them. Small, and often on purpose.
  const between = talks
    .slice(1)
    .map((c, i) => ({ change: smallChange(talks[i].calls[0].system, c.calls[0].system), call: c.calls[0] }))
    .filter(real);
  if (!within.length && between.length) {
    const first = between.reduce((a, b) => (a.change.at <= b.change.at ? a : b));
    const after = tok(Math.max(0, first.call.system.length - first.change.at - Math.max(first.change.was.length, first.change.now.length)));
    if (after >= 500)
      findings.push({
        kind: "prompt_differs_per_user",
        title: "Something that differs from one conversation to the next sits in the middle of the instructions, so what follows it is never shared between conversations",
        evidence: [
          `At character ${first.change.at} of the instructions: ${JSON.stringify(short(first.change.was))} in one conversation, ${JSON.stringify(short(first.change.now))} in the next`,
          `About ${after.toLocaleString("en-US")} tokens of instructions that never change come after it`,
        ],
        tokens_per_conversation: capped(after * 0.9),
        fix: "Move the part that belongs to one user or one conversation (their memory, their name, today's date) to the end of the instructions, after everything that is the same for everyone.",
        safe: true,
      });
  }

  const marked = calls.filter((c) => c.marked);
  if (marked.length && perTalk >= 2) {
    const none = marked.every((c) => c.marks.opening + c.marks.history === 0);
    const openingOnly = !none && marked.every((c) => c.marks.history === 0);
    const historyTokens = Math.round(mean(talks.map((c) => tok(c.calls.at(-1)!.history))));
    if (none && openingTokens >= 1024)
      findings.push({
        kind: "nothing_cached",
        title: "Nothing is marked for caching, so the same instructions and tool list are paid for in full on every call",
        evidence: [`No request carries a cache mark (cache_control)`, `The opening is about ${openingTokens.toLocaleString("en-US")} tokens and is sent ${perTalk.toFixed(1)} times a conversation`],
        tokens_per_conversation: capped(openingTokens * (perTalk - 1) * 0.9),
        fix: "Mark the end of the part that never changes (the last block of the instructions, or the last tool) with cache_control: { type: 'ephemeral' }, through whatever your framework offers for it. Then mark the last message before the newest one as well, so the conversation so far is read from cache too.",
        safe: true,
      });
    else if (openingOnly && perTalk >= 4 && historyTokens >= 2000)
      findings.push({
        kind: "history_not_cached",
        title: "The instructions are cached, but the conversation so far is sent at full price on every call",
        evidence: [
          `Cache marks sit only on the instructions and tools, none in the messages`,
          `By the last call a conversation carries about ${historyTokens.toLocaleString("en-US")} tokens of history, over ${perTalk.toFixed(1)} calls`,
        ],
        tokens_per_conversation: capped(historyTokens * 0.45 * Math.max(1, perTalk - 2)),
        fix: "Add a second cache mark on the last message that will not change (the one before the newest), and move it forward each call. Earlier turns are then read from cache instead of sent again.",
        safe: true,
      });
  }
  // A provider that caches by itself read little from cache although the opening is long and steady.
  if (!marked.length && cachedShare !== undefined && cachedShare < 0.3 && openingTokens >= 1024 && perTalk >= 3 && !within.length)
    findings.push({
      kind: "little_cached",
      title: "Little of the input was read from cache, although every call starts with the same long opening",
      evidence: [
        `${Math.round(cachedShare * 100)}% of input tokens came from cache`,
        `The opening is about ${openingTokens.toLocaleString("en-US")} tokens over ${perTalk.toFixed(1)} calls a conversation`,
      ],
      tokens_per_conversation: capped(openingTokens * (perTalk - 1) * 0.5),
      fix: "Check that the instructions and the tool list come first and are identical from call to call (same order, same wording), and that nothing new is put in front of them. If the provider takes a cache key (prompt_cache_key), send the same one for a whole conversation.",
      safe: true,
    });

  // Big tool results stay in the conversation and are sent again with every later call.
  const big = new Map<string, { count: number; size: number; resent: number }>();
  for (const c of talks) {
    const last = c.calls.at(-1)!;
    const names = new Map(last.called.map((x) => [x.id, x.name]));
    for (const r of last.results) {
      const size = est(r.text);
      const carried = c.calls.filter((call) => call.results.some((x) => x.id === r.id)).length - 1;
      if (size < 1500 || carried < 2) continue;
      const name = names.get(r.id) || "a tool";
      const b = big.get(name) ?? { count: 0, size: 0, resent: 0 };
      big.set(name, { count: b.count + 1, size: b.size + size, resent: b.resent + size * carried });
    }
  }
  if (big.size) {
    const top = [...big.entries()].sort((a, b) => b[1].resent - a[1].resent).slice(0, 4);
    findings.push({
      kind: "big_tool_results",
      title: "Large tool results stay in the conversation and are sent again with every later call",
      evidence: top.map(
        ([name, b]) =>
          `${name}: ${plural(b.count, "result")} of about ${Math.round(b.size / b.count).toLocaleString("en-US")} tokens each, sent again ${(b.resent / b.size).toFixed(1)} times on average`,
      ),
      tokens_per_conversation: Math.round([...big.values()].reduce((sum, b) => sum + b.resent, 0) / talks.length),
      fix: "Cut each of these results down before it goes back to the model: keep the fields and rows the agent uses, cap long lists, drop markup and repeated boilerplate. Trim only what the agent never reads, and keep the tests passing: this one changes what the model sees.",
      safe: false,
    });
  }

  // Tools that are described to the model on every call and were never used in any conversation of the round.
  const offered = new Map<string, number>();
  for (const c of calls) for (const t of c.tools) offered.set(t.name, Math.max(offered.get(t.name) ?? 0, est(t.text)));
  const used = new Set(calls.flatMap((c) => c.called.map((x) => x.name)));
  const unused = [...offered.entries()].filter(([name]) => name && !used.has(name)).sort((a, b) => b[1] - a[1]);
  const unusedTokens = unused.reduce((sum, [, size]) => sum + size, 0);
  if (unused.length >= 2 && unusedTokens >= 600)
    findings.push({
      kind: "unused_tools",
      title: `${plural(unused.length, "tool")} of ${offered.size} are described to the model on every call and were not used once in this round`,
      evidence: [
        unused
          .slice(0, 8)
          .map(([name, size]) => `${name} (${size.toLocaleString("en-US")})`)
          .join(", "),
        `Together about ${unusedTokens.toLocaleString("en-US")} tokens on every call that lists them`,
      ],
      // Cached, a tool's description is read at a tenth of the price; it is still paid for on every call that lists it.
      tokens_per_conversation: Math.round(unusedTokens * mean(talks.map((c) => c.calls.filter((x) => x.tools.length > 0).length)) * (cachedShare !== undefined && cachedShare > 0.5 ? 0.1 : 1)),
      fix: "Shorten their descriptions, or offer them only when they are needed (a search tool that loads the rest on demand). The round's tasks may simply not need them, so don't remove a tool because it was unused here: ask the user.",
      safe: false,
    });

  // The same tool called with the same arguments more than once in one conversation.
  let repeats = 0;
  const repeated = new Map<string, number>();
  for (const c of talks) {
    const seen = new Map<string, number>();
    for (const x of c.calls.at(-1)!.called) seen.set(`${x.name} ${x.args}`, (seen.get(`${x.name} ${x.args}`) ?? 0) + 1);
    for (const [key, n] of seen)
      if (n > 1) {
        repeats += n - 1;
        const name = key.split(" ")[0];
        repeated.set(name, (repeated.get(name) ?? 0) + n - 1);
      }
  }
  if (repeats >= 2)
    findings.push({
      kind: "repeated_calls",
      title: "The agent made the same tool call with the same arguments more than once in a conversation",
      evidence: [
        [...repeated.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, n]) => `${name}: ${plural(n, "repeat")}`)
          .join(", "),
      ],
      tokens_per_conversation: Math.round((repeats / talks.length) * mean(calls.map((c) => tok(c.history))) * 0.2),
      fix: "Tell the agent in its instructions that a result it already has need not be fetched again, or keep the results of a conversation and answer a repeat from them.",
      safe: false,
    });

  return {
    conversations: talks.length,
    calls: calls.length,
    calls_per_conversation: Math.round(perTalk * 10) / 10,
    opening_tokens: openingTokens,
    tokens_per_call: Math.round(mean(calls.map((c) => tok(opening(c) + c.history)))),
    ...(cachedShare !== undefined && { cached_share: Math.round(cachedShare * 100) / 100 }),
    findings: findings.sort((a, b) => b.tokens_per_conversation - a.tokens_per_conversation),
  };
}
