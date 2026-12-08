// `apl panel`: the live panel in the apl window's right pane (SPEC §5.10). On top, always: YOUR MOVE (everything that is
// the user's to do now). Below: the view (Audit, Plan, Rounds), which follows the run on its own: the audit when it is
// written, the plan when it is, the rounds when they start. Keys: tab or 1–3 views, ↑↓ pick or scroll, → or enter open,
// esc back, enter opens YOUR MOVE's first step in place (signing in, a key: panel-form.ts), c moves Claude Code to the playground computer, l opens the link.
// The mouse works too: click a tab, a task, a failure, a step of YOUR MOVE or "back"; the wheel scrolls.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { configDir } from "@agent-playground/runta";
import { keySteps, loginStep } from "./key-flows.ts";
import { openInBrowser } from "./onboarding.ts";
import { renderTop } from "./panel.ts";
import { newForm, renderForm, submit, typeInto, type Form } from "./panel-form.ts";
import { failureList, lastPairs, roundSummaries } from "./panel-data.ts";
import { tmuxOk, watchPlayground } from "./panel-facts.ts";
import { auditTab, planTab, roundsTab, tabBar, TABS, type Listing, type Tab } from "./panel-tabs.ts";
import { conversationView, taskView, type ConversationData } from "./panel-views.ts";
import { dim, tilde, tone } from "./style.ts";
import { windowView } from "./window-view.ts";

/** Where the panel notes what went wrong, so a crash is never silent. */
const LOG = join(configDir(), "panel.log");
const note = (err: unknown) => {
  try {
    appendFileSync(LOG, `${new Date().toISOString()} ${(err as Error)?.stack ?? String(err)}\n`);
  } catch {
    // nowhere to write: the panel still keeps going
  }
};
const MOUSE_ON = "\x1b[?1000h\x1b[?1006h";
const MOUSE_OFF = "\x1b[?1000l\x1b[?1006l";

type Open = { kind: "task"; id: string } | { kind: "pair"; round: number; task: string; persona: string };
/** What a click on a screen row does. */
type RowAction = { kind: "todo"; i: number } | { kind: "tabs" } | { kind: "item"; i: number } | { kind: "back" } | { kind: "page" };

export async function panelApp(repo: string) {
  process.on("uncaughtException", note);
  process.on("unhandledRejection", note);
  const w = watchPlayground(repo);
  let form: Form | undefined; // a YOUR MOVE step opened in place
  let tab: Tab = "Audit";
  let followed: Tab | undefined; // the view the run last moved to on its own
  let scroll = 0;
  const selected: Record<"Plan" | "Rounds", number> = { Plan: 0, Rounds: 0 };
  let open: Open | undefined;
  let conversation: ConversationData | undefined;
  let rowActions: Array<RowAction | undefined> = [];
  let tabRanges: ReturnType<typeof tabBar>["ranges"] = [];

  const rounds = () => w.facts.remote?.state.rounds ?? [];
  const personaName = (id: string) => w.plan?.personas.find((p) => p.id === id)?.name ?? id;
  const switchTo = (t: Tab) => {
    tab = t;
    open = undefined;
    scroll = 0;
  };
  /** The view follows the run: it moves on its own when something new appears, and the user can switch any time after. */
  const follow = () => {
    const now: Tab = rounds().length ? "Rounds" : w.plan ? "Plan" : "Audit";
    if (now !== followed) {
      followed = now;
      switchTo(now);
    }
  };

  const loadConversation = async () => {
    if (open?.kind !== "pair" || !w.progress) return;
    const q = new URLSearchParams({ t: w.progress.token, round: String(open.round), task: open.task, persona: open.persona });
    const res = await fetch(`${w.progress.base}/api/pair?${q}`);
    if (res.ok) conversation = (await res.json()) as ConversationData;
    draw();
  };
  const openItem = (i: number) => {
    if (tab === "Plan" && w.plan?.tasks[i]) {
      selected.Plan = i;
      open = { kind: "task", id: w.plan.tasks[i].id };
    } else if (tab === "Rounds" && failureList(rounds())[i]) {
      selected.Rounds = i;
      const f = failureList(rounds())[i];
      open = { kind: "pair", round: f.round, task: f.task_id, persona: f.persona_id };
      conversation = undefined;
      void loadConversation();
    }
    scroll = 0;
  };

  const viewLines = (width: number): Listing => {
    const o = open;
    if (o?.kind === "task") {
      const task = w.plan?.tasks.find((t) => t.id === o.id);
      const last = lastPairs(rounds()).get(o.id);
      return { lines: task && w.plan ? taskView(task, w.plan, last && { pass: Boolean(last.pass), reason: last.reason, persona: personaName(last.persona_id) }, width) : [], items: [] };
    }
    if (o?.kind === "pair")
      return { lines: conversationView(conversation, `${w.plan?.tasks.find((t) => t.id === o.task)?.title ?? o.task} · round ${o.round}`, personaName(o.persona), width), items: [] };
    if (tab === "Audit") return { lines: auditTab(w.audit, width), items: [] };
    if (tab === "Plan") return planTab(w.plan, Object.fromEntries([...lastPairs(rounds())].map(([id, x]) => [id, x.pass])), width, selected.Plan);
    return roundsTab(roundSummaries(rounds()), width, selected.Rounds);
  };

  const draw = () => {
    try {
      drawNow();
    } catch (err) {
      note(err);
      process.stdout.write(`\x1b[H\x1b[2J\n  ${dim(`The panel hit an error and keeps going: ${(err as Error).message.slice(0, 80)}`)}\n  ${dim(`Details: ${tilde(LOG)}`)}`);
    }
  };
  const drawNow = () => {
    follow();
    const width = process.stdout.columns ?? 60;
    const rows = process.stdout.rows ?? 40;
    const view = windowView(w.facts);
    if (form?.closesAt && Date.now() > form.closesAt) form = undefined;
    const more = view.todo.some((t) => t.command?.startsWith("apl ") && t.command !== form?.command);
    const opened = form && { command: form.command, ...renderForm(form, width - 10, Date.now(), more) };
    const top = renderTop(view, width, opened);
    const bar = tabBar(tab, width);
    tabRanges = bar.ranges;
    const listing = viewLines(width);
    const room = Math.max(4, rows - top.lines.length - bar.lines.length - 1);

    const list = !open && (tab === "Plan" || tab === "Rounds") ? tab : undefined;
    if (list && listing.items.length) {
      const line = listing.items[Math.min(selected[list], listing.items.length - 1)];
      if (line < scroll + 1) scroll = Math.max(0, line - 2);
      if (line >= scroll + room - 1) scroll = line - room + 3;
    }
    scroll = Math.max(0, Math.min(scroll, listing.lines.length - room));
    const shown = listing.lines.slice(scroll, scroll + room);
    while (shown.length < room) shown.push("");

    // What a click on each row does
    rowActions = [...top.lines.map((): RowAction | undefined => undefined), { kind: "tabs" } as RowAction, undefined];
    top.todoRows.forEach((r, i) => (rowActions[r] = { kind: "todo", i }));
    if (opened?.pageRow !== undefined && top.formRow !== undefined) rowActions[top.formRow + opened.pageRow] = { kind: "page" };
    shown.forEach((_, r) => {
      const at = scroll + r;
      const item = listing.items.indexOf(at);
      rowActions.push(item >= 0 ? { kind: "item", i: item } : open && at === 1 ? { kind: "back" } : undefined);
    });

    const below = listing.lines.length > room ? tone.line(`   ${scroll + room < listing.lines.length ? "↓ more" : "↑ top"}`) : "";
    const hints = open ? "esc back · ↑↓ scroll · click back" : list && listing.items.length ? "↑↓ pick · → open · tab views · click to open" : "tab views · ↑↓ scroll · click a tab";
    process.stdout.write(`\x1b[H\x1b[2J${[...top.lines, ...bar.lines, ...shown].join("\n")}\n  ${dim(hints)}${below}`);
  };

  /** Opens a YOUR MOVE step in place, under its line: signing in, or the keys still missing (looked up first). */
  const openForm = (command: string) => {
    if (form?.command === command && !form.closesAt) return void (form = undefined); // a second click closes it
    if (command === "apl login") form = newForm(command, [loginStep()]);
    else {
      const f = (form = newForm(command, [], "Checking which keys you still need…"));
      keySteps(repo)
        .then((steps) => {
          f.steps = steps;
          if (!steps.length) {
            f.done.push("Every key is already stored.");
            f.closesAt = Date.now() + 4000;
          }
        })
        .catch((err: Error) => (f.error = /sign(ed)? in|credentials|token/i.test(err.message) ? "Sign in to Runta first (step 1): your keys are kept in your Runta account." : err.message))
        .finally(() => {
          f.busy = undefined;
          draw();
        });
    }
  };
  const submitForm = (f: Form) => {
    const spinner = setInterval(draw, 100);
    void submit(f, draw, openInBrowser)
      .then((finished) => {
        if (!finished) return;
        f.closesAt = Date.now() + (f.notes.length ? 30000 : 6000);
        return w.refresh();
      })
      .finally(() => {
        clearInterval(spinner);
        draw();
      });
  };

  /** Moves Claude Code (the window's left pane) to the playground computer: apl connect in its place. */
  const handOff = () => {
    const left = tmuxOk("list-panes", "-F", "#{pane_index} #{pane_id}")
      ?.split("\n")
      .find((l) => l.startsWith("0 "))
      ?.split(" ")[1];
    if (!left || !w.pg()) return;
    tmuxOk("respawn-pane", "-k", "-t", left, `${process.execPath} ${process.argv[1]} connect ${w.pg()!.name} --in-window`);
    tmuxOk("set", "@apl_where", "the playground computer");
    tmuxOk("select-pane", "-t", left);
    w.facts.where = "the playground computer";
  };
  /** Runs one step of YOUR MOVE: signing in or a key opens in place; the hand-off moves Claude Code. */
  const doTodo = (i: number) => {
    const t = windowView(w.facts).todo[i];
    if (t?.command?.startsWith("apl ")) openForm(t.command);
    else if (t?.command === "press c") handOff();
  };

  /** While a step is open, every key goes to it: the key being pasted may hold any character. */
  const onFormKey = (f: Form, k: string) => {
    if (f.closesAt) form = undefined;
    else {
      const asked = typeInto(f, k);
      if (asked === "cancel" && !f.busy) form = undefined;
      else if (asked === "submit") submitForm(f);
    }
    draw();
  };
  const onKey = (k: string) => {
    if (form) return onFormKey(form, k);
    const view = windowView(w.facts);
    const list = !open && (tab === "Plan" || tab === "Rounds") ? tab : undefined;
    const count = tab === "Plan" ? (w.plan?.tasks.length ?? 0) : failureList(rounds()).length;
    if (k === "\t" || k === "\x1b[Z") switchTo(TABS[(TABS.indexOf(tab) + (k === "\t" ? 1 : TABS.length - 1)) % TABS.length]);
    else if (/^[1-3]$/.test(k)) switchTo(TABS[Number(k) - 1]);
    else if (open && (k === "\x1b" || k === "\x1b[D" || k === "\x7f" || k === "q")) {
      open = undefined;
      conversation = undefined;
    } else if (k === "\x1b[B" || k === "j") {
      if (list && count) selected[list] = Math.min(count - 1, selected[list] + 1);
      else scroll++;
    } else if (k === "\x1b[A" || k === "k") {
      if (list && count) selected[list] = Math.max(0, selected[list] - 1);
      else scroll = Math.max(0, scroll - 1);
    } else if (k === "\x1b[C" && list) openItem(selected[list]);
    else if (k === "\r" || k === "\n") {
      const first = view.todo.findIndex((t) => t.command?.startsWith("apl "));
      if (first >= 0) doTodo(first);
      else if (list) openItem(selected[list]);
    } else if (k === "c" && view.todo.some((t) => t.command === "press c")) handOff();
    else if (k === "l" && w.facts.link) openInBrowser(w.facts.link);
    else if (k === "\u0003") {
      process.stdout.write(`${MOUSE_OFF}\x1b[?25h`);
      process.exit(0);
    }
    draw();
  };
  /** A mouse report (SGR): left click on a row or a tab, or the wheel. */
  const onMouse = (button: number, x: number, y: number) => {
    if (button === 64) scroll = Math.max(0, scroll - 3);
    else if (button === 65) scroll += 3;
    else if (button === 0) {
      const action = rowActions[y - 1];
      if (action?.kind === "tabs") {
        const hit = tabRanges.find((r) => x >= r.from && x <= r.to);
        if (hit) switchTo(hit.tab);
      } else if (action?.kind === "todo") doTodo(action.i);
      else if (action?.kind === "page" && form?.steps[form.at]?.page) form.opened = openInBrowser(form.steps[form.at].page!);
      else if (action?.kind === "item") openItem(action.i);
      else if (action?.kind === "back") {
        open = undefined;
        conversation = undefined;
      }
    }
    draw();
  };

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdout.write(`\x1b[?25l${MOUSE_ON}`);
  process.stdin.on("data", (data: string) => {
    const mouse = [...data.matchAll(/\x1b\[<(\d+);(\d+);(\d+)M/g)];
    if (mouse.length) return mouse.forEach((m) => onMouse(Number(m[1]), Number(m[2]), Number(m[3])));
    if (/\x1b\[<\d+;\d+;\d+m/.test(data)) return; // a button release
    onKey(data);
  });
  process.stdout.on("resize", draw);
  setInterval(() => (open?.kind === "pair" && conversation?.live ? loadConversation() : undefined), 3000); // a running pair, live
  setInterval(draw, 1000);
  draw();
}
