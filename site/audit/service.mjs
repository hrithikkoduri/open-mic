// The website's audits: reading a repo now, and the ones already read. Each new one costs real money, so a repo is read
// once for each version of its code, and all of them together have a limit for the day.
import { auditRepo } from "./agent.mjs";
import { AUDITS } from "./examples.mjs";
import { plainWords } from "./plain.mjs";
import { AuditError, parseRepo, repoFacts, repoFiles } from "./repo.mjs";
import { findSecrets, TEST_FILE } from "./secrets.mjs";
import { auditKey, defaultStore } from "./store.mjs";

const DAY_USD = 10;
/** Raised when audits get better: a saved one is then read again, the next time someone asks for it. */
export const EDITION = 2;
/** Two at once for each copy of this function: more would only make every reader wait. */
const AT_ONCE = 2;
let running = 0;

const usd = (u) => u.input * 5e-6 + u.cached * 5e-7 + u.output * 30e-6;
const dayKey = (now) => `spent/${now.toISOString().slice(0, 10)}`;

async function spend(store, day, cost) {
  const sofar = (await store.read(day)) ?? { usd: 0, audits: 0 };
  await store.write(day, { usd: sofar.usd + cost, audits: sofar.audits + 1 });
}

/** The newest audit of a repo, or one of the examples; undefined when it was never read. */
export async function savedAudit(link, { store = defaultStore() } = {}) {
  const { slug } = parseRepo(link);
  return (await store.read(auditKey(slug))) ?? AUDITS.find((a) => a.facts.slug.toLowerCase() === slug.toLowerCase());
}

/** The audit of a repo as its code is now: the saved one when it is of this version, else a new one. `say` hears each step. */
export async function audit(link, { say = () => {}, store = defaultStore(), env = process.env, now = () => new Date(), read = { repoFacts, repoFiles, auditRepo, plainWords } } = {}) {
  const facts = await read.repoFacts(parseRepo(link), { token: env.GITHUB_TOKEN });
  const saved = await savedAudit(facts.slug, { store });
  const apiKey = env.OPENAI_API_KEY;
  const same = saved?.facts.sha === facts.sha;
  if (same && (saved.edition === EDITION || !apiKey || store.missing)) return saved;
  if (!apiKey || store.missing) throw new AuditError("We can't read new repos right now. Open Mic can read it on your Mac instead.");
  const day = dayKey(now());
  const spent = (await store.read(day)) ?? { usd: 0, audits: 0 };
  const full = spent.usd >= Number(env.AUDIT_DAY_USD ?? DAY_USD);
  if (same && (full || running >= AT_ONCE)) return saved;
  if (full) throw new AuditError("We've read all the repos we can today. Try again tomorrow, or let Open Mic read it on your Mac.");
  if (running >= AT_ONCE) throw new AuditError("A few repos are being read already. Try again in a minute.");
  running++;
  const began = Date.now();
  try {
    say("Getting the code from GitHub");
    const files = await read.repoFiles(facts);
    say(`Found ${files.size} files`);
    const { usage, missing: _missing, ...found } = await read.auditRepo({ facts: { ...facts, files: files.size }, files, apiKey, say });
    say("Putting it in plain words");
    const words = await read.plainWords(found, { apiKey });
    const keys = [...files].filter(([p]) => !TEST_FILE.test(p)).flatMap(([, text]) => findSecrets(text)).length;
    const done = { ...found, plain: words.plain, edition: EDITION, keys, read_at: now().toISOString(), seconds: Math.round((Date.now() - began) / 1000) };
    await store.write(auditKey(facts.slug), done);
    const cost = usd(usage) + usd(words.usage);
    await spend(store, day, cost);
    console.log(`${facts.slug}: ${done.seconds} s, $${cost.toFixed(2)}`);
    return done;
  } catch (err) {
    if (!same) throw err;
    console.error(err);
    return saved; // the older one still holds
  } finally {
    running--;
  }
}
