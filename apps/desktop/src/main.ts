// The desktop app's page. Everything it shows comes from the CLI through the app's commands (src-tauri/src/lib.rs):
// the sessions (open-mic sessions --json) and what opening one means (open-mic open --json). Terminals are real PTYs.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { mark, wordmark } from "./brand.ts";
import { detailOf, type Driver, type Opened, type Session, type SessionList } from "./sessions.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const store = { repo: "open-mic.repo", driver: "open-mic.driver", split: "open-mic.split" };

let repo = localStorage.getItem(store.repo) ?? "";
let driver: Driver = (localStorage.getItem(store.driver) as Driver) ?? "claude";
let activeIndex: number | undefined;
let terms: Term[] = [];
let watchUrl: string | null = null;

// ---------- terminals

/** One PTY drawn by xterm.js; closing it stops what runs in it. */
class Term {
  private xterm = new Terminal({
    fontFamily: '"SF Mono", ui-monospace, Menlo, monospace',
    fontSize: 12.5,
    lineHeight: 1.15,
    cursorBlink: true,
    allowProposedApi: true,
    theme: { background: "#141414", foreground: "#ecebe6", cursor: "#ecebe6", selectionBackground: "#3a3a3a", black: "#1a1a1a", brightBlack: "#6c6b66" },
    scrollback: 20000,
  });
  private fit = new FitAddon();
  private id = 0;
  private stops: Array<() => void> = [];

  constructor(private el: HTMLElement) {
    this.xterm.loadAddon(this.fit);
    this.xterm.open(el);
    this.fit.fit();
  }

  async start(command: string, cwd: string) {
    this.id = await invoke<number>("pty_open", { command, cwd, cols: this.xterm.cols, rows: this.xterm.rows });
    const id = this.id;
    this.stops.push(await listen<{ id: number; data: string }>("pty://data", (e) => e.payload.id === id && this.xterm.write(e.payload.data)));
    this.stops.push(await listen<{ id: number }>("pty://exit", (e) => e.payload.id === id && this.xterm.write("\r\n\x1b[2m[it ended: close this session, or open it again]\x1b[0m\r\n")));
    const input = this.xterm.onData((data) => void invoke("pty_write", { id, data }).catch(() => undefined));
    this.stops.push(() => input.dispose());
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.el);
    this.stops.push(() => ro.disconnect());
    this.xterm.focus();
  }

  resize() {
    this.fit.fit();
    if (this.id) void invoke("pty_resize", { id: this.id, cols: this.xterm.cols, rows: this.xterm.rows }).catch(() => undefined);
  }

  close() {
    for (const stop of this.stops) stop();
    if (this.id) void invoke("pty_close", { id: this.id });
    this.xterm.dispose();
    this.el.replaceChildren();
  }
}

// ---------- the sessions side

function showRepo() {
  $("repo-name").textContent = repo ? repo.split("/").pop()! : "No repo yet";
  $("repo-path").textContent = repo || "Pick your agent's repo to see its sessions.";
  $("pick-repo").textContent = repo ? "Change repo…" : "Choose repo…";
}

function showDriver(installed?: Driver | null) {
  for (const b of document.querySelectorAll<HTMLButtonElement>(".segmented button")) b.setAttribute("aria-checked", String(b.dataset.driver === driver));
  if (installed === null) note("Neither Claude Code nor Codex is installed on this Mac.", true);
}

function note(text: string, error = false) {
  const el = $("side-note");
  el.textContent = text;
  el.classList.toggle("error", error);
}

async function loadSessions() {
  const list = $<HTMLUListElement>("session-list");
  list.replaceChildren();
  if (!repo) return;
  note("Looking for this repo's playgrounds…");
  try {
    const got = JSON.parse(await invoke<string>("sessions", { repo, codex: driver === "codex" })) as SessionList;
    note(got.notes.join(" "));
    showDriver(got.driver);
    for (const s of got.sessions) list.append(row(s));
  } catch (err) {
    note(String(err), true);
  }
}

function row(s: Session): HTMLLIElement {
  const li = document.createElement("li");
  li.dataset.index = String(s.index);
  li.classList.toggle("active", s.index === activeIndex);
  const dot = document.createElement("span");
  dot.className = `dot ${s.kind}`;
  const name = document.createElement("span");
  name.className = "s-name";
  name.textContent = s.kind === "new" ? "Start something new" : s.playground!;
  const detail = document.createElement("span");
  detail.className = "s-detail";
  detail.textContent = detailOf(s);
  li.append(dot, name, detail);
  li.onclick = () => void openSession(s);
  return li;
}

// ---------- one session

function view(which: "empty" | "opening" | "session") {
  $("empty").hidden = which !== "empty";
  $("opening").hidden = which !== "opening";
  $("session").hidden = which !== "session";
}

function closeSession() {
  for (const t of terms) t.close();
  terms = [];
  watchUrl = null;
  $<HTMLIFrameElement>("watch").src = "about:blank";
  activeIndex = undefined;
  for (const li of document.querySelectorAll(".session-list li")) li.classList.remove("active");
  view("empty");
}

async function openSession(s: Session) {
  closeSession();
  activeIndex = s.index;
  for (const li of document.querySelectorAll<HTMLLIElement>(".session-list li")) li.classList.toggle("active", li.dataset.index === String(s.index));
  $("opening-text").textContent = s.kind === "wake" ? `Starting ${s.playground}'s computers again (about a minute)…` : "Opening…";
  view("opening");
  let opened: Opened;
  try {
    opened = JSON.parse(await invoke<string>("open_session", { repo, index: s.index, codex: driver === "codex" })) as Opened;
  } catch (err) {
    view("empty");
    note(`Nothing opened: ${String(err).replace(/^open-mic: /, "")}`, true);
    return;
  }
  $("session-title").textContent = opened.title ?? (s.playground || "New session");
  $("session-where").textContent = opened.where === "your laptop" ? "on your laptop" : "on the playground computer";
  $("agent-title").textContent = `${opened.driver === "codex" ? "Codex" : "Claude Code"} · ${opened.where}`;
  const banner = $("banner");
  banner.hidden = !opened.notes.length;
  banner.textContent = opened.notes.join("\n");
  view("session");
  const agent = new Term($("agent-term"));
  terms.push(agent);
  await agent.start(opened.left, repo);
  watchUrl = opened.watch;
  $("open-watch").hidden = !watchUrl;
  $("watch").hidden = !watchUrl;
  $("side-term").hidden = Boolean(watchUrl);
  if (watchUrl) {
    $("side-title").textContent = "Watch page";
    $<HTMLIFrameElement>("watch").src = watchUrl;
  } else {
    $("side-title").textContent = "Run view";
    const side = new Term($("side-term"));
    terms.push(side);
    await side.start(opened.panel, repo);
  }
  agent.resize();
}

// ---------- the split between the agent and the side pane

function dragSplit() {
  const panes = $("panes");
  const saved = localStorage.getItem(store.split);
  if (saved) panes.style.setProperty("--left", saved);
  $("divider").onpointerdown = (down) => {
    const box = panes.getBoundingClientRect();
    const move = (e: PointerEvent) => {
      const pct = Math.min(75, Math.max(30, ((e.clientX - box.left) / box.width) * 100));
      panes.style.setProperty("--left", `${pct}%`);
      for (const t of terms) t.resize();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      localStorage.setItem(store.split, panes.style.getPropertyValue("--left"));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
    down.preventDefault();
  };
}

// ---------- start

document.querySelector(".wordmark")!.innerHTML = wordmark(2);
$("big-mark").innerHTML = mark(10);
$("pick-repo").onclick = async () => {
  const picked = await invoke<string | null>("pick_repo");
  if (!picked) return;
  repo = picked;
  localStorage.setItem(store.repo, repo);
  closeSession();
  showRepo();
  await loadSessions();
};
$("refresh").onclick = () => void loadSessions();
$("close-session").onclick = closeSession;
$("open-watch").onclick = () => watchUrl && void invoke("open_in_browser", { url: watchUrl });
for (const b of document.querySelectorAll<HTMLButtonElement>(".segmented button"))
  b.onclick = () => {
    driver = b.dataset.driver as Driver;
    localStorage.setItem(store.driver, driver);
    showDriver();
    void loadSessions();
  };
dragSplit();
void (async () => {
  const given = await invoke<string | null>("initial_repo").catch(() => null);
  if (given) {
    repo = given;
    localStorage.setItem(store.repo, repo);
  }
  showRepo();
  showDriver();
  await loadSessions();
})();
