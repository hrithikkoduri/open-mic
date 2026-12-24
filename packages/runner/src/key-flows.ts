// The steps behind YOUR MOVE's "Sign in to Runta" and "Add the key" (SPEC §5.10, §7): what each key is for, where to
// make it, how it's kept, the check with its provider and where it's saved. The panel's inline form walks them; open-mic
// login and open-mic keys use the same checks, so the terminal and the panel never disagree.
import { keySecretName, playersOn, playgroundEndpoint, resolvePlayground, SANDBOX_KEY, type AgentConfig, type LlmEndpoint, type PlaygroundRef } from "@open-mic/core";
import { account, endpointsFor, missingKeys, readAgentConfig, readPlan, saveRuntaToken, type Account } from "@open-mic/runta";
import { Runta } from "@runta/runta-sdk";
import { checkEndpoint, endpointLabel, keyPageOf, providerName, providerPage } from "./endpoint-check.ts";
import { KEPT_HERE, KEPT_ON_RUNTA, keyPays, RUNTA_DASHBOARD, whyKey, whySandboxKey, type KeyUse } from "./onboarding.ts";

export interface FormStep {
  /** "login", or "key:<endpoint name>": what the desktop app submits a value to. */
  id: string;
  /** Why it is asked for, in one line: "Your agent runs on gpt-5, so it needs an OpenAI key". */
  title: string;
  /** Numbered: where to go and what to do there. A step with a link opens it on a click. */
  steps: Array<{ label: string; detail: string; note?: string; link?: string }>;
  kept: string[];
  /** The field's label: "Runta API key". */
  input: string;
  /** Where the key is made; Enter on an empty field opens it. */
  page?: string;
  checking: string;
  /** Checks the value with its provider: why it was refused, or notes worth passing on when it wasn't. */
  check(value: string): Promise<{ refused?: string; notes?: string[] }>;
  /** Saves it; says where. */
  save(value: string): Promise<string>;
}

/** A Runta API key, checked by listing the account's computers. */
export async function checkRuntaToken(value: string): Promise<{ refused?: string; computers: number }> {
  if (!value.startsWith("rt")) return { refused: "That doesn't look like a Runta API key (they start with rt).", computers: 0 };
  try {
    return { computers: (await new Runta({ token: value }).runtimes.list()).length };
  } catch (err) {
    return { refused: `Runta didn't accept that key (${(err as Error).message}). Copy all of it from Settings → Runta API Keys.`, computers: 0 };
  }
}

const shortUrl = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

export function loginStep(): FormStep {
  let computers = 0;
  return {
    id: "login",
    title: "Your tests run on Runta, so they need a Runta key",
    steps: [
      { label: "Sign up or sign in", detail: shortUrl(RUNTA_DASHBOARD), link: RUNTA_DASHBOARD, note: "$50 in free credits. No card needed." },
      { label: "Create an API key", detail: "Settings → Runta API Keys" },
      { label: "Paste it below", detail: "Runta checks it, then it's saved." },
    ],
    kept: KEPT_HERE,
    input: "Runta API key",
    page: RUNTA_DASHBOARD,
    checking: "Checking with Runta…",
    check: async (value) => {
      const r = await checkRuntaToken(value);
      computers = r.computers;
      return r;
    },
    save: async (value) => {
      saveRuntaToken(value);
      return `Signed in to Runta · ${computers} computer${computers === 1 ? "" : "s"} in your account`;
    },
  };
}

/** The repo's LLM endpoints, which of them have a stored key, and which one the playground's own models use. Throws when signed out. */
export async function keyTargets(repo: string, playground?: string) {
  const acct = account();
  const config = readAgentConfig(repo);
  let pg: PlaygroundRef | undefined;
  let shared: string | undefined; // the endpoint the plan's own models use, when it names any
  try {
    pg = resolvePlayground(repo, playground);
    const plan = readPlan(pg);
    if (playersOn(plan) === "llm") shared = playgroundEndpoint(config, plan.llm).name;
  } catch {
    // no playground or plan yet: only the agent needs a key
  }
  const endpoints = endpointsFor(config, pg);
  const missing = await missingKeys(acct, config, pg);
  const stored = Object.fromEntries(endpoints.map((e) => [e.name, !missing.includes(e.name)]));
  const use = (e: LlmEndpoint): KeyUse => ({ agent: config.llm.some((x) => x.name === e.name), playground: e.name === shared });
  return { acct, config, endpoints, stored, missing, use };
}

/** Where to make a key and where it goes: the same two lines for every provider. */
const keyLines = (label: string, page?: string) => [
  { label: "Create a key", detail: page ? shortUrl(page) : `Where you manage ${label}`, link: page },
  { label: "Paste it below", detail: `${label} checks it, then it's saved.` },
];

/** One step per key that isn't stored: the agent's LLM endpoints, then the outside provider it runs code on. */
export async function keySteps(repo: string): Promise<FormStep[]> {
  const t = await keyTargets(repo);
  const more = t.endpoints.length > 1;
  const steps = t.endpoints
    .filter((e) => !t.stored[e.name])
    .map((e): FormStep => {
      const label = endpointLabel(e);
      const page = keyPageOf(e);
      return {
        id: `key:${e.name}`,
        title: whyKey(e, t.use(e), more),
        steps: keyLines(label, page),
        kept: [keyPays(t.use(e)), ...KEPT_ON_RUNTA],
        input: `${label} API key`,
        page,
        checking: `Checking with ${label}…`,
        check: async (value) => {
          const c = await checkEndpoint(e, value);
          return { refused: c.refused, notes: c.problems };
        },
        save: async (value) => {
          await t.acct.runta.secrets.set(keySecretName(e.name), value);
          return `${label} key saved in your Runta account`;
        },
      };
    });
  const sandbox = t.missing.includes(SANDBOX_KEY) && sandboxStep(t.config, t.acct);
  return sandbox ? [...steps, sandbox] : steps;
}

/** The key of the outside provider the agent runs its code on (sandbox: external), if it has one. */
export function sandboxStep(config: Pick<AgentConfig, "sandbox">, acct: Account): FormStep | undefined {
  const s = config.sandbox;
  if (s.mode !== "external") return undefined;
  const label = providerName(s.host);
  const page = providerPage(s.host);
  return {
    id: `key:${SANDBOX_KEY}`,
    title: whySandboxKey(label),
    steps: keyLines(label, page),
    kept: ["Pays only for the code your agent runs.", ...KEPT_ON_RUNTA],
    input: `${label} API key`,
    page,
    checking: `Checking with ${label}…`,
    check: async (value) => {
      const status = await fetch(`https://${s.host}/`, { headers: { [s.header]: s.value_template.replace("${secret}", value) } })
        .then((r) => r.status)
        .catch(() => 0);
      // Reachable and not refused is all this can say; the first test conversation checks it for real.
      return status === 401 || status === 403 ? { refused: `${label} refused this key (${status}). Copy all of it and paste it again.` } : {};
    },
    save: async (value) => {
      await acct.runta.secrets.set(keySecretName(SANDBOX_KEY), value);
      return `${label} key saved in your Runta account`;
    },
  };
}
