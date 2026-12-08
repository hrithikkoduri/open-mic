// The basic progress page (SPEC §5.6): one self-contained HTML file. Overview, Plan, Personas, Rounds, and each
// pair's conversation (live while it runs). Polls the server every 3 s. Text from the plan and the conversations is
// only ever set with textContent. The designed page replaces this in M8.
export const PROGRESS_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Playground</title>
<style>
:root { --bg:#f7f7f5; --card:#fff; --ink:#1d1d1b; --muted:#6b6b66; --line:#e4e3de; --pass:#1f7a4d; --fail:#b3261e; --run:#9a6700; --accent:#2b59c3; }
@media (prefers-color-scheme: dark) { :root { --bg:#151514; --card:#1e1e1c; --ink:#ecebe6; --muted:#9a9993; --line:#33322f; --pass:#4cc38a; --fail:#ff8a80; --run:#e3b341; --accent:#8ab4f8; } }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
header { padding:20px 16px 0; max-width:1100px; margin:0 auto; }
h1 { font-size:20px; margin:0; } h2 { font-size:16px; margin:0 0 10px; } .sub { color:var(--muted); font-size:13px; }
nav { display:flex; gap:4px; margin-top:14px; border-bottom:1px solid var(--line); overflow-x:auto; }
nav button { background:none; border:0; padding:8px 12px; font:inherit; color:var(--muted); cursor:pointer; border-bottom:2px solid transparent; white-space:nowrap; }
nav button.on { color:var(--ink); border-bottom-color:var(--accent); }
main { max-width:1100px; margin:0 auto; padding:16px; display:grid; gap:12px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; }
.stats { display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:12px; }
.stat b { display:block; font-size:22px; } .stat span { color:var(--muted); font-size:13px; }
.bar { height:8px; background:var(--line); border-radius:4px; overflow:hidden; margin-top:6px; } .bar i { display:block; height:100%; background:var(--accent); }
table { width:100%; border-collapse:collapse; } th, td { text-align:left; padding:7px 8px; border-top:1px solid var(--line); vertical-align:top; font-size:14px; }
th { color:var(--muted); font-weight:500; border-top:0; }
tr.click { cursor:pointer; } tr.click:hover td { background:color-mix(in srgb, var(--accent) 7%, transparent); }
.pill { display:inline-block; padding:1px 8px; border-radius:99px; font-size:12px; border:1px solid currentColor; }
.pass { color:var(--pass); } .fail { color:var(--fail); } .running { color:var(--run); } .muted { color:var(--muted); }
ul { margin:4px 0 0; padding-left:18px; } li { margin:2px 0; }
.turn { padding:8px 10px; border-radius:8px; margin:6px 0; white-space:pre-wrap; word-break:break-word; }
.turn.user { background:color-mix(in srgb, var(--accent) 10%, transparent); }
.turn.agent { background:color-mix(in srgb, var(--pass) 10%, transparent); }
.turn.step { font:12px/1.4 ui-monospace, Menlo, monospace; color:var(--muted); padding:4px 10px; }
.who { font-size:12px; color:var(--muted); display:block; margin-bottom:2px; }
.err { color:var(--fail); }
.picker { display:flex; gap:6px; flex-wrap:wrap; }
.picker button { font:inherit; font-size:13px; padding:3px 12px; border-radius:99px; border:1px solid var(--line); background:var(--card); color:var(--muted); cursor:pointer; }
.picker button.on { background:var(--accent); border-color:var(--accent); color:var(--bg); }
.close { float:right; font:inherit; font-size:13px; background:none; border:1px solid var(--line); border-radius:6px; color:var(--muted); padding:2px 10px; cursor:pointer; }
</style>
</head>
<body>
<header><h1 id="title">Agent Playground</h1><div class="sub" id="subtitle">Loading…</div><nav id="tabs"></nav></header>
<main id="main"></main>
<script>
const TABS = ["Overview", "Plan", "Personas", "Rounds"];
let tab = location.hash.slice(1) || "Overview", data, open, pairView, error;
const pct = (x) => (x === undefined || x === null ? "–" : Math.round(x * 100) + "%");
const usd = (x) => "$" + (x || 0).toFixed(2);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) if (k === "on") el.onclick = v; else if (v !== undefined && v !== false) el.setAttribute(k, v);
  for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const card = (...kids) => h("div", { class: "card" }, ...kids);
const verdict = (p) => p.status === "done" ? h("span", { class: "pill " + (p.pass ? "pass" : "fail") }, p.pass ? "pass" : "fail") : h("span", { class: "pill " + (p.status === "running" ? "running" : "muted") }, p.status);
const taskTitle = (id) => (data.tasks.find((t) => t.id === id) || { title: id }).title;
const personaName = (id) => (data.personas.find((p) => p.id === id) || { name: id }).name;

function overview() {
  const s = data.state, r = s.rounds.filter((x) => x.status === "done").at(-1), spent = s.budget.spent_usd, limit = data.stop_rules.budget_usd;
  const of = r ? " · round " + r.n : "";
  return [
    h("div", { class: "stats" },
      card(h("div", { class: "stat" }, h("b", {}, String(s.rounds.filter((x) => !x.token_saving).length)), h("span", {}, "rounds · until " + pct(data.stop_rules.target_pass_rate) + " pass"))),
      card(h("div", { class: "stat" }, h("b", {}, r ? pct(r.core_pass_rate) : "–"), h("span", {}, "core pass rate" + of + " · target " + pct(data.stop_rules.target_pass_rate)))),
      card(h("div", { class: "stat" }, h("b", {}, r ? pct(r.fresh_pass_rate) : "–"), h("span", {}, "fresh pass rate" + of))),
      card(h("div", { class: "stat" }, h("b", {}, usd(spent) + " of " + usd(limit)), h("span", {}, "budget"), h("div", { class: "bar" }, h("i", { style: "width:" + Math.min(100, (100 * spent) / limit) + "%" }))))),
    data.stop ? card(h("b", {}, data.stop.reason === "target_met" || data.stop.reason === "max_rounds" ? "The rounds are over: " : "Paused for your answer in Claude Code: "), data.stop.detail) : undefined,
    card(h("h2", {}, "Goals"), h("ul", {}, data.goals.map((g) => h("li", {}, g.text)))),
    card(h("h2", {}, "Each round"), data.pairs_per_round.core + " core pairs (the same every round) and " + data.pairs_per_round.fresh + " fresh pairs (new each round), from " + data.tasks.length + " tasks × " + data.personas.length + " personas."),
    s.rounds.length ? roundsTable() : card("No rounds yet."),
  ];
}
function roundsTable() {
  return card(h("h2", {}, "Rounds"), h("table", {}, h("tr", {}, ["Round", "Status", "Passed", "Core", "Fresh", "Cost", "Commit"].map((x) => h("th", {}, x))),
    [...data.state.rounds].reverse().map((r) => h("tr", { class: "click", on: () => { tab = "Rounds"; open = r.n; render(); } },
      h("td", {}, r.n), h("td", {}, r.token_saving ? "token-saving check · " + r.status : r.status), h("td", {}, r.pairs.filter((p) => p.pass).length + " / " + r.pairs.length),
      h("td", {}, pct(r.core_pass_rate)), h("td", {}, pct(r.fresh_pass_rate)), h("td", {}, usd(r.usd)), h("td", { class: "muted" }, r.commit || "")))));
}
function plan() {
  return data.tasks.map((t) => card(h("h2", {}, t.title, " ", h("span", { class: "muted" }, t.id)),
    h("div", {}, t.opening),
    t.hidden_details.length ? [h("div", { class: "sub" }, "Knows, but says only when asked"), h("ul", {}, t.hidden_details.map((d) => h("li", {}, d)))] : undefined,
    h("div", { class: "sub" }, "What the judge checks"), h("ul", {}, t.success_criteria.map((c) => h("li", {}, c)))));
}
function personas() {
  return data.personas.map((p) => card(h("h2", {}, p.name, " ", h("span", { class: "muted" }, p.id)),
    h("div", { class: "sub" }, [p.clarity, p.expertise, "patience " + p.patience, p.tone, p.language].filter(Boolean).join(" · ")),
    h("div", {}, "Voice: " + p.voice), p.behaviours && p.behaviours.length ? h("ul", {}, p.behaviours.map((b) => h("li", {}, b))) : undefined));
}
function rounds() {
  const r = data.state.rounds.find((x) => x.n === open) || data.state.rounds.at(-1);
  if (!r) return [card("No rounds yet.")];
  return [
    h("div", { class: "picker" }, data.state.rounds.map((x) => h("button", { class: x.n === r.n ? "on" : "", on: () => { open = x.n; pairView = undefined; render(); } }, x.token_saving ? "Token-saving check" : "Round " + x.n))),
    pairView ? conversation() : undefined,
    card(h("table", {}, h("tr", {}, ["Task", "Persona", "Kind", "Verdict", "Blame", "Reason", "Cost"].map((x) => h("th", {}, x))),
      r.pairs.map((p) => h("tr", { class: "click", on: () => showPair(r.n, p) },
        h("td", {}, taskTitle(p.task_id)), h("td", {}, personaName(p.persona_id)), h("td", { class: "muted" }, p.kind), h("td", {}, verdict(p)),
        h("td", {}, p.blame && p.blame !== "none" ? p.blame : ""), h("td", {}, p.reason || p.error || ""), h("td", {}, p.usd !== undefined ? usd(p.usd) : ""))))),
  ];
}
async function showPair(n, p) { pairView = { n, p }; await loadPair(); render(); window.scrollTo({ top: 0, behavior: "smooth" }); }
async function loadPair() {
  const { n, p } = pairView;
  const res = await fetch("/api/pair?round=" + n + "&task=" + encodeURIComponent(p.task_id) + "&persona=" + encodeURIComponent(p.persona_id));
  pairView.data = await res.json();
}
function conversation() {
  const { p, data: d } = pairView, run = (d && d.run) || { turns: [] };
  return card(h("button", { class: "close", on: () => { pairView = undefined; render(); } }, "Close"), h("h2", {}, taskTitle(p.task_id) + " × " + personaName(p.persona_id), " ", d && d.live ? h("span", { class: "pill running" }, "live") : undefined),
    run.verdict ? h("div", {}, h("b", { class: run.verdict.pass ? "pass" : "fail" }, run.verdict.pass ? "Pass. " : "Fail. "), run.verdict.reason,
      run.verdict.evidence && run.verdict.evidence.length ? h("ul", {}, run.verdict.evidence.map((e) => h("li", { class: "muted" }, typeof e === "string" ? e : JSON.stringify(e)))) : undefined) : undefined,
    run.turns.length ? run.turns.map((t) => h("div", { class: "turn " + t.role }, t.role === "step" ? undefined : h("span", { class: "who" }, t.role === "user" ? "Simulated user" : "Agent"), t.text)) : h("div", { class: "muted" }, "Waiting for the first message…"),
    run.process_log ? [h("div", { class: "sub" }, "The agent's own log"), h("div", { class: "turn step" }, run.process_log)] : undefined);
}
function render() {
  document.getElementById("tabs").replaceChildren(...TABS.map((t) => h("button", { class: t === tab ? "on" : "", on: () => { tab = t; location.hash = t; render(); } }, t)));
  const main = document.getElementById("main");
  if (error) return main.replaceChildren(card(h("span", { class: "err" }, error)));
  if (!data) return;
  document.getElementById("title").textContent = "Agent Playground · " + data.playground;
  document.getElementById("subtitle").textContent = data.state.status + " · branch " + data.branch;
  main.replaceChildren(...[].concat(tab === "Plan" ? plan() : tab === "Personas" ? personas() : tab === "Rounds" ? rounds() : overview()).filter(Boolean));
}
async function poll() {
  try {
    const res = await fetch("/api/state");
    if (!res.ok) throw new Error(res.status === 401 ? "This link has no valid token. Run apl link to get the right one." : "The server said " + res.status);
    data = await res.json(); error = undefined;
    if (pairView && pairView.data && pairView.data.live) await loadPair();
  } catch (e) { error = e.message; }
  render();
}
history.replaceState(null, "", location.pathname + location.hash);
poll(); setInterval(poll, 3000);
</script>
</body>
</html>
`;
