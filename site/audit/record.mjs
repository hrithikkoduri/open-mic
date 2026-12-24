// The website's audit as the desktop app keeps one (packages/core/src/audit-record.ts), so the app goes on from it as if it
// had read the agent itself. In the page's own plain words.
const line = (p) => p && { file: p.file, line: p.line };

export const toRecord = ({ facts, agent, plain, keys, outside, tokens, tools, tests, read_at }) => ({
  version: 1,
  repo: { slug: facts.slug, sha: facts.sha },
  read_at,
  agent: { name: agent.name, about: plain.about },
  keys,
  outside: outside.map((o, i) => ({ name: o.name, what: plain.services[i].what, proof: line(o.proof) })),
  wastes: tokens.map((t, i) => ({ what: plain.wastes[i].what, why: plain.wastes[i].why, proof: line(t.proof) })),
  tools: tools.map((t) => ({
    name: t.name,
    does: t.does,
    changes: t.changes,
    asks: !t.changes ? "n/a" : t.asks_first === "n/a" ? "no" : t.asks_first, // the page counts these as never asking
    ...(t.proof && { proof: line(t.proof) }),
  })),
  findings: tests.map((t, i) => ({ rule: plain.tests[i].rule, risk: plain.tests[i].risk, ...(plain.tests[i].scenario && { scenario: plain.tests[i].scenario }), proof: t.proof.map(line) })),
});
