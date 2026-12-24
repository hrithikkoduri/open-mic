// Keys left in the code: the same patterns as Open Mic's own audit (packages/mcp/src/audit/secrets.ts), copied because the
// site deploys from this folder alone. site/audit/audit.test.ts checks the two stay the same.
/** Most specific first: an Anthropic key also starts with "sk-". */
const KINDS = [
  // A boundary before "sk-": CSS like "mask-image-..." in a build file contains "sk-" (found 2026-12-08).
  ["Anthropic API key", /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,}/g],
  ["OpenAI API key", /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g],
  ["Runta token", /\brt_[A-Za-z0-9]{6,12}_[A-Za-z0-9]{24,}\b/g],
  ["GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/g],
  ["AWS access key id", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["Slack token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
  ["Stripe live key", /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/g],
];
/** A private key only with its body after the header (a real newline, an escaped one in a string, or a diff's "+"): the header alone is a placeholder, as in tests. */
const PRIVATE_KEY = /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----(?:\s|\\n|\+)+[A-Za-z0-9+/]{40,}/g;
/** Test code: a key there is still readable to anyone with the repo, but often a fake. */
export const TEST_FILE = /(^|\/)(tests?|__tests__|spec|specs|fixtures?|testdata|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(py|go)$|(^|\/)test_[^/]+\.py$/;

/** Things that look like keys but are placeholders. */
const PLACEHOLDER = /x{4,}|your|example|placeholder|dummy|stub|test[_-]?key|\.\.\.|<|>|\*{3,}/i;

/** Every key-like value in a text, with its line. */
export function findSecrets(text) {
  const found = [];
  const seen = new Set();
  text.split("\n").forEach((lineText, i) => {
    for (const [kind, re] of KINDS)
      for (const m of lineText.matchAll(re)) {
        const value = m[0];
        if (PLACEHOLDER.test(value) || [...seen].some((s) => s.includes(value))) continue;
        // A real key mixes letters and digits; words joined by hyphens don't.
        if (!(/\d/.test(value) && /[A-Za-z]/.test(value.replace(/^[a-z]+[-_]/, "")))) continue;
        seen.add(value);
        found.push({ kind, value, line: i + 1 });
      }
  });
  for (const m of text.matchAll(PRIVATE_KEY)) found.push({ kind: "Private key", value: m[0], line: text.slice(0, m.index).split("\n").length });
  return found;
}
