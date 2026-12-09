// `open-mic panel`: the live panel in the open-mic window's right pane (SPEC §5.10). On top, always: YOUR MOVE (everything that is
// the user's to do now). Below: the view (Audit, Plan, Rounds), which follows the run on its own: the audit when it is
// written, the plan when it is, the rounds when they start. Keys: tab or 1–3 views; ↑↓ pick a task or failure; enter
// opens it in place, under its line (enter or esc folds it); enter on YOUR MOVE opens its first step in place (signing
// in, a key: panel-form.ts); c moves Claude Code to the playground computer; l opens the link. The mouse works too:
// click a tab, a task, a failure or a step of YOUR MOVE; the wheel and page up/down scroll.
import { tokenEconomicsReport } from "./report.ts";
import { appendFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { handoffFile, writeConfirm } from "@open-mic/core";
import { configDir, editPlan } from "@open-mic/runta";
import { keySteps, loginStep } from "./key-flows.ts";
import { openInBrowser } from "./onboarding.ts";
import { renderTop } from "./panel.ts";
import { clip } from "./panel-clip.ts";
import { mouseOf, splitKeys } from "./panel-keys.ts";
import { flowMap, MAP_MIN_WIDTH } from "./panel-map.ts";
import { DIAL_CELLS, planFormEdit, planFormRows, renderPlanForm, type FormAction } from "./panel-plan-form.ts";
import { newForm, renderForm, submit, typeInto, type Form } from "./panel-form.ts";
import { lastPairs, pairList, roundSummaries } from "./panel-data.ts";
import { tmuxOk, watchPlayground } from "./panel-facts.ts";
import { toggleTabArgs } from "./window-look.ts";
import { auditTab, detailWidth, planTab, roundsTab, tabBar, TABS, type Listing, type Tab } from "./panel-tabs.ts";
import { conversationDetail, taskDetail, type ConversationData } from "./panel-views.ts";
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

/** What a click on a screen row does. */
type RowAction = { kind: "todo"; i: number } | { kind: "tabs" } | { kind: "item"; i: number } | { kind: "page" } | { kind: "watch" };
/** Keys that still do their usual thing while the plan form is open: the tabs, the Commands tab, paging, quitting. */
const PASS_THROUGH = /^(\t|\x1b\[Z|[1-4]|t|\u0003|\x1b\[5~|\x1b\[6~)$/;

export async function panelApp(repo: string) {
  process.on("uncaughtException", note);
  process.on("unhandledRejection", note);
  const w = watchPlayground(repo);
  let form: Form | undefined; // a YOUR MOVE step opened in place
  // Where Enter goes: YOUR MOVE's first step, or the task or failure picked with ↑↓ (↑ past the first comes back up).
  let focus: "move" | "view" = "move";
  let tab: Tab = "Audit";
  let followed: Tab | undefined; // the view the run last moved to on its own
  let scroll = 0;
  const selected: Record<"Plan" | "Rounds", number> = { Plan: 0, Rounds: 0 };
  let expanded = false; // the picked task or failure shows its details under it
  let reveal = false; // bring the picked item (and its details) into view on the next draw
  let room = 20;
  let conversation: ConversationData | undefined;
  // The plan form (panel-plan-form.ts): open while Claude Code waits for the plan to be confirmed.
  let planCursor = 0;
  let planFlash: string | undefined;
  let planDials = new Map<number, number>();
  let wasConfirming = false;
  const confirming = () => Boolean(w.confirm && w.wholePlan);
  let rowActions: Array<RowAction | undefined> = [];
  let tabRanges: ReturnType<typeof tabBar>["ranges"] = [];

  const rounds = () => w.facts.remote?.state.rounds ?? [];
  /** What the token round measured against the last test round, once it has run. */
  const tokenFixes = () =>
    tokenEconomicsReport(
      rounds().filter((r) => !r.token_saving),
      rounds()
        .filter((r) => r.token_saving)
        .at(-1),
    );
  const hasMove = () => windowView(w.facts).todo.some((t) => t.command?.startsWith("open-mic "));
  const personaName = (id: string) => w.plan?.personas.find((p) => p.id === id)?.name ?? id;
  const switchTo = (t: Tab) => {
    tab = t;
    expanded = false;
    scroll = 0;
  };
  /** The view follows the run: it moves on its own when something new appears, and the user can switch any time after. */
  const follow = () => {
    const now: Tab = rounds().length ? "Rounds" : w.plan ? "Plan" : "Audit";
    if (now !== followed) {
      followed = now;
      switchTo(now);
    }
    if (confirming() && !wasConfirming) {
      // Claude Code just asked: the form opens in front, with the keys going to it.
      switchTo("Plan");
      focus = "view";
      planCursor = 0;
      planFlash = undefined;
    }
    wasConfirming = confirming();
  };

  const pickedFailure = () => pairList(rounds())[selected.Rounds];
  const loadConversation = async () => {
    const f = pickedFailure();
    if (!expanded || tab !== "Rounds" || !f || !w.progress) return;
    const q = new URLSearchParams({ t: w.progress.token, round: String(f.round), task: f.task_id, persona: f.persona_id });
    const res = await fetch(`${w.progress.base}/api/pair?${q}`);
    const now = pickedFailure(); // still the same test? (compare its ids: the list is rebuilt on every read)
    if (res.ok && now && now.round === f.round && now.task_id === f.task_id && now.persona_id === f.persona_id) conversation = (await res.json()) as ConversationData;
    draw();
  };
  /** Picks a task or failure; the details stay open on the new pick when they were open. */
  const pick = (list: "Plan" | "Rounds", i: number) => {
    if (selected[list] === i) return;
    selected[list] = i;
    reveal = true;
    if (list === "Rounds" && expanded) {
      conversation = undefined;
      void loadConversation();
    }
  };
  /** Enter or a click on an item: opens its details under it, or folds them when they're already open there. */
  const toggleItem = (i: number) => {
    const list = tab === "Plan" || tab === "Rounds" ? tab : undefined;
    if (!list) return;
    focus = "view";
    const same = selected[list] === i;
    pick(list, i);
    expanded = same ? !expanded : true;
    reveal = true;
    if (list === "Rounds" && expanded) {
      conversation = undefined;
      void loadConversation();
    }
  };

  const taskDetails = (width: number) => {
    const task = w.plan?.tasks[selected.Plan];
    if (!task || !w.plan) return undefined;
    const last = lastPairs(rounds()).get(task.id);
    return taskDetail(task, w.plan, last && { pass: Boolean(last.pass), reason: last.reason, persona: personaName(last.persona_id) }, detailWidth(width));
  };
  const viewLines = (width: number): Listing => {
    if (tab === "Audit") return { lines: auditTab(w.audit, width, w.facts.where), items: [] };
    if (tab === "Map") return { lines: width >= MAP_MIN_WIDTH + 4 ? flowMap(width, w.facts.where, w.plan?.target) : auditTab(undefined, width), items: [] };
    if (tab === "Plan" && confirming()) {
      const form = renderPlanForm(w.wholePlan!, planCursor, width, planFlash);
      planDials = form.dialFrom;
      return { lines: form.lines, items: form.rowLine };
    }
    const picked = (t: "Plan" | "Rounds") => (focus === "view" || !hasMove() ? selected[t] : -1); // no cursor while Enter goes to YOUR MOVE
    const open = expanded && picked(tab) >= 0;
    if (tab === "Plan") return planTab(w.plan, Object.fromEntries([...lastPairs(rounds())].map(([id, x]) => [id, x.pass])), width, picked("Plan"), open ? taskDetails(width) : undefined);
    const f = pickedFailure();
    const names = { task: (id: string) => w.plan?.tasks.find((t) => t.id === id)?.title ?? id, persona: personaName };
    return roundsTab(
      roundSummaries(rounds()),
      width,
      picked("Rounds"),
      open && f ? conversationDetail(conversation, personaName(f.persona_id), detailWidth(width)) : undefined,
      names,
      w.plan?.target,
      tokenFixes(),
    );
  };

  let lastFrame = "";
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
    const more = view.todo.some((t) => t.command?.startsWith("open-mic ") && t.command !== form?.command);
    const opened = form && { command: form.command, ...renderForm(form, width - 12, Date.now(), more) };
    const top = renderTop(view, width, opened, focus === "move", Math.floor(Date.now() / 120));
    const bar = tabBar(tab, width);
    tabRanges = bar.ranges;
    const listing = viewLines(width);
    room = Math.max(4, rows - top.lines.length - bar.lines.length - 1);

    const list = tab === "Plan" || tab === "Rounds" ? tab : undefined;
    if (list && listing.items.length && reveal) {
      // The picked item in view, with as much of its details as fit; the wheel is free to scroll after.
      const formOpen = list === "Plan" && confirming();
      const at = Math.min(formOpen ? planCursor : selected[list], listing.items.length - 1);
      const line = listing.items[at];
      const end = expanded && !formOpen ? (listing.items[at + 1] ?? listing.lines.length) : line + 1;
      if (line < scroll + 1) scroll = Math.max(0, line - 2);
      else if (end > scroll + room - 1) scroll = Math.min(line - 1, end - room + 1);
      reveal = false;
    }
    scroll = Math.max(0, Math.min(scroll, listing.lines.length - room));
    const shown = listing.lines.slice(scroll, scroll + room);
    while (shown.length < room) shown.push("");

    // What a click on each row does
    rowActions = [...top.lines.map((): RowAction | undefined => undefined), { kind: "tabs" } as RowAction, undefined];
    top.todoRows.forEach((r, i) => (rowActions[r] = { kind: "todo", i }));
    if (opened?.pageRow !== undefined && top.formRow !== undefined) rowActions[top.formRow + opened.pageRow] = { kind: "page" };
    if (top.watchRow !== undefined) rowActions[top.watchRow] = { kind: "watch" };
    shown.forEach((_, r) => {
      const at = scroll + r;
      const item = listing.items.indexOf(at);
      rowActions.push(item >= 0 ? { kind: "item", i: item } : undefined);
    });

    const below = listing.lines.length > room ? tone.line(`   ${scroll + room < listing.lines.length ? "↓ more" : "↑ top"}`) : "";
    const picking = list && listing.items.length;
    const hints =
      tab === "Plan" && confirming()
        ? "↑↓ move · space ticks · ←→ dial · enter on a button · click works too"
        : picking && focus === "move" && hasMove()
          ? `↓ pick a ${list === "Plan" ? "task" : "failure"} · tab views · click to open`
          : picking && expanded
            ? "enter or esc folds it · ↑↓ next · wheel or pgup/pgdn scrolls"
            : picking
              ? "↑↓ pick · enter opens it here · tab views"
              : "tab views · ↑↓ scroll · click a tab";
    // No flicker: skip an unchanged frame; otherwise overwrite in place (each line cleared to its end, then everything
    // below), inside a synchronized update, never wiping the whole screen first.
    const frame = [...top.lines, ...bar.lines, ...shown, `  ${dim(hints)}${below}`].map((l) => clip(l, width));
    const text = frame.map((l) => `${l}\x1b[K`).join("\n");
    if (text === lastFrame) return;
    lastFrame = text;
    process.stdout.write(`\x1b[?2026h\x1b[H${text}\x1b[J\x1b[?2026l`);
  };

  /** Opens a YOUR MOVE step in place, under its line: signing in, or the keys still missing (looked up first). */
  const openForm = (command: string) => {
    if (form?.command === command && !form.closesAt) return void (form = undefined); // a second click closes it
    if (command === "open-mic login") form = newForm(command, [loginStep()]);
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

  /** Moves Claude Code (the window's left pane) to the playground computer: open-mic connect in its place. */
  const handOff = (playground = w.pg()?.name) => {
    const left = tmuxOk("list-panes", "-F", "#{pane_index} #{pane_id}")
      ?.split("\n")
      .find((l) => l.startsWith("0 "))
      ?.split(" ")[1];
    if (!left || !playground) return;
    // If connecting fails, the pane stays with the error and a retry, instead of closing (tmux closes a pane whose command exits).
    const connect = `${JSON.stringify(process.execPath)} ${JSON.stringify(process.argv[1])} connect ${playground} --in-window`;
    tmuxOk(
      "respawn-pane",
      "-k",
      "-t",
      left,
      `until ${connect}; do printf '\\n  Couldn'"'"'t open Claude Code on the playground computer (the error is above). Press Enter to try again.\\n'; read -r _; done`,
    );
    tmuxOk("set", "@open_mic_where", "the playground computer");
    tmuxOk("select-pane", "-t", left);
    w.facts.where = "the playground computer";
  };
  /**
   * The automatic move: once setup_playground_computer has finished in this window, Claude Code moves to the playground
   * computer by itself, a few seconds later (time for its last message there to be read). No key to press.
   */
  let moveAt: number | undefined;
  const autoMove = () => {
    if (!w.handoff || w.facts.where !== "your laptop") return;
    moveAt ??= Date.now() + 4000;
    if (Date.now() < moveAt) return;
    handOff(w.handoff.playground);
    rmSync(handoffFile(repo), { force: true });
    w.facts.movedAt = new Date().toISOString();
    tmuxOk("set", "@open_mic_moved_at", w.facts.movedAt); // kept in the window, so a panel restart remembers it
    w.handoff = undefined;
    moveAt = undefined;
  };
  /** Runs one step of YOUR MOVE: signing in or a key opens in place; the hand-off moves Claude Code. */
  const doTodo = (i: number) => {
    const t = windowView(w.facts).todo[i];
    if (t?.url) openInBrowser(t.url);
    else if (t?.command?.startsWith("open-mic ")) {
      focus = "move";
      openForm(t.command);
    } else if (t?.command === "press c") handOff();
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
  /** One action on a row of the plan form: a tick, a dial, or a button's answer to Claude Code. */
  const actOnPlan = (i: number, action: FormAction) => {
    const pg = w.pg();
    const row = w.wholePlan && planFormRows(w.wholePlan)[i];
    if (!pg || !row || !w.wholePlan || !w.confirm) return;
    planCursor = i;
    planFlash = undefined;
    reveal = true;
    if (row.kind === "button") {
      if (action !== "toggle") return;
      writeConfirm(repo, { ...w.confirm, ...(row.action === "confirm" ? { confirmed_at: new Date().toISOString() } : { change_requested_at: new Date().toISOString() }) });
      return void w.refresh();
    }
    const edits = planFormEdit(w.wholePlan, row, action);
    if (typeof edits === "string") return void (planFlash = edits);
    if (!edits.length) return;
    try {
      editPlan(pg, edits);
    } catch (err) {
      planFlash = `That change didn't save: ${(err as Error).message.slice(0, 120)}`;
    }
    void w.refresh();
  };
  const onPlanKey = (k: string) => {
    const count = planFormRows(w.wholePlan!).length;
    if (k === "\x1b[B" || k === "j") planCursor = Math.min(count - 1, planCursor + 1);
    else if (k === "\x1b[A" || k === "k") planCursor = Math.max(0, planCursor - 1);
    else if (k === " " || k === "\r" || k === "\n" || k === "x") actOnPlan(planCursor, "toggle");
    else if (k === "\x1b[D" || k === "h" || k === "-") actOnPlan(planCursor, "less");
    else if (k === "\x1b[C" || k === "l" || k === "+" || k === "=") actOnPlan(planCursor, "more");
    reveal = true;
    draw();
  };
  const onKey = (k: string) => {
    if (form) return onFormKey(form, k);
    if (tab === "Plan" && confirming() && !PASS_THROUGH.test(k)) return onPlanKey(k);
    const view = windowView(w.facts);
    const list = tab === "Plan" || tab === "Rounds" ? tab : undefined;
    const count = tab === "Plan" ? (w.plan?.tasks.length ?? 0) : pairList(rounds()).length;
    if (k === "\t" || k === "\x1b[Z") switchTo(TABS[(TABS.indexOf(tab) + (k === "\t" ? 1 : TABS.length - 1)) % TABS.length]);
    else if (/^[1-4]$/.test(k)) switchTo(TABS[Number(k) - 1]);
    else if (expanded && (k === "\x1b" || k === "\x1b[D" || k === "\x7f" || k === "q")) {
      expanded = false;
      reveal = true;
    } else if (k === "\x1b[B" || k === "j") {
      if (list && count && focus === "move" && hasMove()) {
        focus = "view"; // the first ↓ goes into the list
        reveal = true;
      } else if (list && count) pick(list, Math.min(count - 1, selected[list] + 1));
      else scroll++;
    } else if (k === "\x1b[A" || k === "k") {
      if (list && count && selected[list] === 0 && focus === "view" && hasMove()) {
        focus = "move";
        expanded = false;
      } else if (list && count) pick(list, Math.max(0, selected[list] - 1));
      else scroll = Math.max(0, scroll - 1);
    } else if (k === "\x1b[5~") scroll = Math.max(0, scroll - (room - 2));
    else if (k === "\x1b[6~") scroll += room - 2;
    else if (k === "\x1b[C" && list && count && !expanded) toggleItem(selected[list]);
    else if (k === "\r" || k === "\n") {
      const first = view.todo.findIndex((t) => t.url || t.command?.startsWith("open-mic "));
      if (first >= 0 && (focus === "move" || !list || !count)) doTodo(first);
      else if (list && count) toggleItem(selected[list]);
    } else if (k === "c" && view.todo.some((t) => t.command === "press c")) handOff();
    else if (k === "l" && w.facts.link) openInBrowser(w.facts.link);
    else if (k === "t") {
      const session = tmuxOk("display", "-p", "#{session_name}");
      if (session) tmuxOk(...toggleTabArgs(session)); // to the Commands tab
    } else if (k === "\u0003") {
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
      else if (action?.kind === "item" && tab === "Plan" && confirming()) {
        // A click on a dial's track sets it; anywhere else on a row ticks it or presses its button.
        const from = planDials.get(action.i);
        const row = planFormRows(w.wholePlan!)[action.i];
        if (from !== undefined && row?.kind === "dial" && x >= from && x < from + DIAL_CELLS) actOnPlan(action.i, { set: Math.round(((x - from) / (DIAL_CELLS - 1)) * row.max) });
        else if (row?.kind === "dial") planCursor = action.i;
        else actOnPlan(action.i, "toggle");
      } else if (action?.kind === "item") toggleItem(action.i);
      else if (action?.kind === "watch" && w.facts.link) openInBrowser(w.facts.link);
    }
    draw();
  };

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdout.write(`\x1b[?25l${MOUSE_ON}`);
  process.stdin.on("data", (data: string) => {
    const keys = splitKeys(data);
    const typed = keys.filter((k) => !k.startsWith("\x1b[<")).join("");
    if (form && !form.closesAt && typed) onFormKey(form, typed); // a pasted key arrives whole
    for (const k of keys) {
      const m = mouseOf(k);
      if (m) onMouse(m.button, m.x, m.y);
      else if (!k.startsWith("\x1b[<") && !(form && !form.closesAt)) onKey(k);
    }
  });
  process.stdout.on("resize", () => {
    lastFrame = ""; // a resize needs a full redraw
    process.stdout.write("\x1b[2J");
    draw();
  });
  setInterval(() => (expanded && tab === "Rounds" && conversation?.live ? loadConversation() : undefined), 3000); // a running pair, live
  setInterval(() => {
    autoMove();
    draw();
  }, 1000);
  setInterval(() => (w.facts.activity || windowView(w.facts).todo.length ? draw() : undefined), 120); // the boxes' travelling segments, NOW's spinner and shimmer
  draw();
}
