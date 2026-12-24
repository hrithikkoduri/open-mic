// The steps behind YOUR MOVE's "Sign in to Runta" and "Add the key" (SPEC §5.10, §7): what each key is for, where to
// make it, how it's kept, the check with its provider and where it's saved. The panel's inline form walks them; open-mic
// login and open-mic keys use the same checks, so the terminal and the panel never disagree.
import { keySecretName, playersOn, playgroundEndpoint, resolvePlayground, type LlmEndpoint, type PlaygroundRef } from "@open-mic/core";
import { account, credentialsPath, endpointsFor, keyStatus, readAgentConfig, readPlan, saveRuntaToken } from "@open-mic/runta";
import { Runta } from "@runta/runta-sdk";
import { checkEndpoint, endpointLabel, keyPageOf } from "./endpoint-check.ts";
import { keyKept, keyWho, RUNTA_ABOUT, RUNTA_DASHBOARD, runtaKept, type KeyUse } from "./onboarding.ts";
import { tilde } from "./style.ts";

export interface FormStep {
  /** "login", or "key:<endpoint name>": what the desktop app submits a value to. */
  id: string;
  title: string;
  about: string;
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
    title: "Sign in to Runta",
    about: RUNTA_ABOUT,
    steps: [
      { label: "Sign up or sign in", detail: shortUrl(RUNTA_DASHBOARD), link: RUNTA_DASHBOARD, note: "New accounts get $50 in free credits. No card needed." },
      { label: "Create an API key", detail: "Settings → Runta API Keys" },
      { label: "Paste it below", detail: "It starts with rt and stays hidden." },
    ],
    kept: runtaKept(tilde(credentialsPath())),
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
  const stored = await keyStatus(
    acct,
    endpoints.map((e) => e.name),
  );
  const use = (e: LlmEndpoint): KeyUse => ({ agent: config.llm.some((x) => x.name === e.name), playground: e.name === shared });
  return { acct, endpoints, stored, use };
}

/** One step per endpoint with no stored key. */
export async function keySteps(repo: string): Promise<FormStep[]> {
  const t = await keyTargets(repo);
  const todo = t.endpoints.filter((e) => !t.stored[e.name]);
  return todo.map((e) => {
    const label = endpointLabel(e);
    const page = keyPageOf(e);
    const models = e.models.length ? ` and that ${e.models.join(", ")} ${e.models.length === 1 ? "is" : "are"} there` : "";
    return {
      id: `key:${e.name}`,
      title: `${label} API key`,
      about: keyWho(e, t.use(e)),
      steps: [
        { label: "Create a key", detail: page ? shortUrl(page) : `in your ${label} account`, link: page },
        { label: "Paste it below", detail: `It stays hidden. ${label} checks it${models}, then it's saved to Runta.` },
      ],
      kept: keyKept(e, page),
      input: `${label} API key`,
      page,
      checking: `Checking with ${label}…`,
      check: async (value) => {
        const c = await checkEndpoint(e, value);
        return { refused: c.refused, notes: c.problems };
      },
      save: async (value) => {
        const secret = await t.acct.runta.secrets.set(keySecretName(e.name), value);
        return `${label} key saved in your Runta account as "${secret.displayName}"`;
      },
    };
  });
}
