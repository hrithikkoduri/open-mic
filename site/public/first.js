// The first page: paste a link, watch the repo being read, see what could go wrong, open it in the app (src/first.mjs).
import { AUDITS } from "/examples.js";

const DOWNLOAD = document.querySelector("script[data-download]").dataset.download;
const page = document.getElementById("page");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A visit's timers stop when another page opens. */
let visit = 0;
const wait = (ms) => {
  const mine = visit;
  return new Promise((done) => setTimeout(() => mine === visit && done(), still ? 0 : ms));
};

/** owner/name out of whatever was pasted: a link, github.com/…, open-mic.dev/…, or the name itself. */
function slugOf(text) {
  const m = text.trim().replace(/^git@github\.com:/, "").replace(/^(https?:\/\/)?(www\.)?(github\.com|open-mic\.dev)\//, "").match(/^([\w.-]+)\/([\w.-]+)/);
  // This site's own pages have two-part addresses too.
  return m && !/^(docs|demo)$/.test(m[1]) && `${m[1]}/${m[2].replace(/\.git$/, "")}`;
}
const go = (url) => {
  history.pushState(null, "", url);
  render();
};

function render() {
  visit++;
  const slug = slugOf(location.pathname.slice(1));
  scrollTo(0, 0);
  if (!slug) {
    home();
    // "How it works" is further down this page.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return;
  }
  const saved = AUDITS.find((a) => a.facts.slug.toLowerCase() === slug.toLowerCase());
  return saved ? report(saved) : live(slug);
}

const top = (title, line) => `<header><img class="robot" src="/img/agent.svg" width="92" height="92" alt="" /><div><h1>${title}</h1><p class="about" role="status">${line}</p></div></header>`;

/** Reads the repo now, on the server, and shows each file as the agent opens it. */
async function live(slug) {
  const mine = visit;
  page.className = "audit reading";
  page.innerHTML = `${top(esc(slug.split("/")[1]), "Reading the code. This takes about a minute.")}<ol class="log"></ol>`;
  const log = page.querySelector(".log");
  const hear = ({ step, audit, error }) => {
    if (mine !== visit) return;
    if (step) {
      log.insertAdjacentHTML("beforeend", `<li>${esc(step)}</li>`);
      if (log.children.length > 9) log.firstElementChild.remove();
    }
    if (audit) report(audit);
    if (error) home(error, slug);
  };
  try {
    const res = await fetch("/api/audit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ repo: slug }) });
    if (!res.ok) throw new Error(res.status);
    const lines = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    for (;;) {
      const { value, done } = await lines.read();
      if (done) break;
      text += value;
      const parts = text.split("\n");
      text = parts.pop();
      for (const part of parts) if (part) hear(JSON.parse(part));
    }
  } catch {
    hear({ error: "We lost the connection while reading that repo. Try again." });
  }
}

/** 28111 as 28.1k: exact enough to stay true between updates of the examples. */
const thousands = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);

/** The film, large, over the page. It ends on "Get your free audit": it closes, and the box for that lights up. */
function film() {
  const show = document.createElement("dialog");
  show.className = "theatre";
  show.setAttribute("aria-label", "The Open Mic film");
  show.innerHTML = `<video src="/film/intro.mp4" poster="/film/poster.webp" controls playsinline width="1920" height="1080"></video><button aria-label="Close the film">Close</button>`;
  const video = show.querySelector("video");
  show.querySelector("button").addEventListener("click", () => show.close());
  show.addEventListener("click", (e) => e.target === show && show.close()); // beside the film
  show.addEventListener("close", () => show.remove());
  video.addEventListener("ended", () => {
    show.close();
    page.querySelector("form")?.classList.add("lit");
    page.querySelector("#repo")?.focus();
  });
  document.body.append(show);
  show.showModal();
  video.play().catch(() => {}); // refused by the browser: its own controls are there
}

function home(problem, slug) {
  page.className = "home";
  page.innerHTML = `
    <button class="film" aria-label="Watch the film, 37 seconds, with sound"><img src="/film/poster.webp" width="1920" height="1080" alt="A robot alone on a stage, in the spotlight. Above it: It bombed, crossed out. Then it didn't." /><span><i aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24"><path d="M8 5.2v13.6L19 12z" fill="currentColor" /></svg></i>Watch the film<small>0:37</small></span></button>
    <div class="ask">
      <h1>Find what breaks your AI agent. Then fix it.</h1>
      <p class="sub">Paste its GitHub link and see what could go wrong for your users.</p>
      <form><label for="repo">github.com/</label><input id="repo" placeholder="you/your-agent" autocomplete="off" autocapitalize="off" spellcheck="false" /><button class="btn">Check my agent</button></form>
      <p class="fine" role="status"${problem ? " data-bad" : ""}>${problem ? esc(problem) : "Free. No account. Public repos."}</p>
      <p class="mac-row"><a class="btn mac ghost" href="${DOWNLOAD}">Download for Mac</a><span>To audit, test and fix your agents. Private repos too.</span></p>
      <ol class="path">
        <li><b>Free check</b><span>We read its code and list what could go wrong.</span></li>
        <li><b>Simulated world</b><span>Simulated users, tricky tasks, and fake services that break.</span></li>
        <li><b>Test rounds</b><span>Your agent goes in, fails, gets fixed, and goes in again.</span></li>
        <li><b>Pull request</b><span>When it holds up, you get the fixes to review.</span></li>
      </ol>
      <p class="try"><b>Or see one we checked</b>${AUDITS.map((a) => `<span><a href="/${a.facts.slug}">${esc(a.called)}</a> <small title="${a.facts.stars.toLocaleString("en-US")} stars on GitHub">(${thousands(a.facts.stars)} ★)</small></span>`).join(" ")}</p>
    </div>`;
  page.querySelector(".film").addEventListener("click", film);
  const form = page.querySelector("form");
  const box = page.querySelector("input");
  if (slug) box.value = slug;
  box.focus({ preventScroll: true });
  box.addEventListener("input", () => {
    if (/github\.com|open-mic\.dev/.test(box.value)) box.value = slugOf(box.value) || box.value;
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const slug = slugOf(box.value);
    if (slug) return go(`/${slug}`);
    const note = page.querySelector(".fine");
    note.dataset.bad = "";
    note.textContent = "Paste a GitHub repo, like owner/name.";
    box.focus();
  });
}

/** The line in the repo that says most about a test: not one from the repo's own tests, nor one another test already shows. */
function proofOf(a, t) {
  const others = a.tests.filter((x) => x !== t).flatMap((x) => x.proof.map((p) => p.file + p.line));
  const p = t.proof.filter((p) => !/(^|\/)test/.test(p.file) && !others.includes(p.file + p.line))[0] ?? t.proof[0];
  return { ...p, url: `https://github.com/${a.facts.slug}/blob/${a.facts.sha}/${p.file}#L${p.line}` };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const see = (a, p) => (p ? `<a href="https://github.com/${a.facts.slug}/blob/${a.facts.sha}/${p.file}#L${p.line}" title="${esc(p.code)}" target="_blank" rel="noreferrer">Code ↗</a>` : "<i></i>");
const chevron = `<svg class="chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>`;

/** What it can do, folded: a line for what it does without asking, what it asks about, and what it only looks up. */
function actions(a) {
  const n = (list, one, many) => `${list.length} ${list.length === 1 ? one : many}`;
  const alone = a.tools.filter((t) => t.changes && t.asks_first !== "yes");
  const asks = a.tools.filter((t) => t.changes && t.asks_first === "yes");
  const reads = a.tools.filter((t) => !t.changes);
  return [
    [alone, `Does ${n(alone, "thing", "things")} without asking first`],
    [asks, `Asks first before ${n(asks, "thing", "things")}`],
    [reads, `Looks things up in ${n(reads, "way", "ways")}`],
  ]
    .filter(([list]) => list.length)
    .map(([list, words]) => `<details><summary>${words}${chevron}</summary><ul>${list.map((t) => `<li><b>${esc(cap(t.does))}</b>${see(a, t.proof)}</li>`).join("")}</ul></details>`)
    .join("");
}

/** The three numbers. One with something behind it opens its list right below them. */
function facts(a) {
  const { plain, outside, tokens, keys } = a;
  const names = outside.map((o) => o.name);
  const list = (items) => `<ul>${items.map(([what, why, p]) => `<li><b>${esc(what)}</b><span>${esc(why)}</span>${see(a, p)}</li>`).join("")}</ul>`;
  return [
    { n: keys, label: keys === 1 ? "leaked key" : "leaked keys", note: keys ? "Anyone with the repo can use them." : "Nothing secret in the code.", tone: keys ? "bad" : "good" },
    {
      n: names.length,
      label: names.length === 1 ? "outside service" : "outside services",
      note: names.length ? `${names.slice(0, 2).join(names.length === 2 ? " and " : ", ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}` : "It works on its own.",
      more: names.length && list(outside.map((o, i) => [o.name, cap(plain.services[i].what), o.proof])),
    },
    {
      n: tokens.length,
      label: tokens.length === 1 ? "way it wastes money" : "ways it wastes money",
      note: tokens.length ? `${plain.wastes[0].what}${tokens.length > 1 ? `, and ${tokens.length - 1} more` : ""}` : "Nothing paid for twice.",
      more: tokens.length && list(tokens.map((t, i) => [plain.wastes[i].what, plain.wastes[i].why, t.proof])),
    },
  ];
}

/** The audit on the page. */
async function report(a) {
  const { plain } = a;
  const numbers = facts(a);
  page.className = "audit";
  page.innerHTML = top(esc(a.agent.name), esc(plain.about));
  const $ = (q) => page.querySelector(q);
  const sections = [
    `<section class="facts">
      <div class="numbers">${numbers.map((f, i) => { const inner = `<b class="${f.tone ?? ""}">${f.n}</b><strong>${f.label}</strong><span>${esc(f.note)}</span>`; return f.more ? `<button aria-expanded="false" data-i="${i}">${inner}${chevron}</button>` : `<div>${inner}</div>`; }).join("")}</div>
      <div class="more" hidden></div>
    </section>`,
    `<section class="tests">
      <h2>What we'd test first</h2>
      <ol>${a.tests.map((t, i) => { const p = proofOf(a, t); return `<li><h3>${esc(plain.tests[i].rule)}</h3><dl><dt>We found</dt><dd>${esc(plain.tests[i].risk)} <a href="${p.url}" title="${esc(p.code)}" target="_blank" rel="noreferrer">See the code</a></dd>${plain.tests[i].scenario ? `<dt>We'd try</dt><dd class="tried">${esc(plain.tests[i].scenario)}</dd>` : ""}</dl></li>`; }).join("")}</ol>
    </section>`,
    ...(a.tools.length ? [`<section class="can"><h2>What it can do</h2>${actions(a)}</section>`] : []),
    `<section class="next">
      ${got(a.facts.slug) ? opening(a.facts.slug) : offer(a.facts.slug)}
    </section>
    <p class="again">Read from ${a.facts.files} files on ${new Date(a.read_at).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.<a href="#" data-again>Read it again now</a><a href="/">Check another repo</a></p>`,
  ];
  for (const html of sections) {
    page.insertAdjacentHTML("beforeend", html);
    await wait(140);
  }
  $("[data-get]")?.addEventListener("click", () => downloaded(a.facts.slug));
  $("[data-again]").addEventListener("click", (e) => {
    e.preventDefault();
    visit++;
    scrollTo(0, 0);
    live(a.facts.slug);
  });
  const more = $(".more");
  for (const button of page.querySelectorAll(".numbers button"))
    button.addEventListener("click", () => {
      const open = button.getAttribute("aria-expanded") === "false";
      for (const other of page.querySelectorAll(".numbers button")) other.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-expanded", String(open));
      more.hidden = !open;
      if (open) more.innerHTML = numbers[button.dataset.i].more;
    });
}

/** The app opens this repo's audit by its name (openmic://, apps/desktop src-tauri/src/link.rs), and fetches it from here. */
const appLink = (slug) => `openmic://audit?repo=${encodeURIComponent(slug)}`;
const GOT = "open-mic.downloaded";
/** Whether this visitor downloaded the app from this repo's audit: coming back, the next step is to open it. */
function got(slug) {
  try {
    return localStorage.getItem(GOT) === slug;
  } catch {
    return false; // storage is off: they see the download again
  }
}

const offer = (slug) => `<h2>Reading only tells you so much.</h2>
      <p>Open Mic puts your agent through these in a simulated world, on <a href="https://runta.com" target="_blank" rel="noreferrer">Runta</a>. It fixes what fails and gives you a pull request.</p>
      <p class="do"><a class="btn big mac" data-get href="${DOWNLOAD}">Download for Mac</a><a class="btn big ghost" href="${appLink(slug)}">Open in Open Mic</a></p>
      <p class="fine">This audit comes along. Nothing to copy, no account.</p>`;

const opening = (slug) => `<h2>Two steps, and this audit is in the app.</h2>
      <ol class="todo"><li><b>Install it.</b> Open the download and drag Open Mic to Applications.</li><li><b>Open your audit.</b> Open Mic gets the code from GitHub, and your Claude Code or Codex starts from what we found.</li></ol>
      <p class="do"><a class="btn big" href="${appLink(slug)}">Open your audit in Open Mic</a></p>
      <p class="fine">Nothing happens? Start Open Mic yourself once, then click again. <a href="${DOWNLOAD}">Download it again</a></p>`;

/** After the download starts: what to do next, in the same place. */
function downloaded(slug) {
  try {
    localStorage.setItem(GOT, slug);
  } catch {
    // storage is off: only this visit knows
  }
  const next = page.querySelector(".next");
  next.innerHTML = opening(slug);
  next.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href^='/']");
  // The other pages (/docs/, /demo/) are pages of their own; this one draws the first page and every /owner/name.
  if (!a || !(a.pathname === "/" || slugOf(a.pathname.slice(1))) || a.hash || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  go(a.getAttribute("href"));
});
addEventListener("popstate", () => {
  // A jump within the first page is the browser's own.
  if (page.className !== "home" || location.pathname !== "/") render();
});
render();
