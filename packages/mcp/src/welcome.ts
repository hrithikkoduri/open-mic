// welcome (SPEC §5.10): Claude Code's first reply when `open-mic` opens the window, so the user never has to guess what to
// type. It says what Open Mic is, where they are, the steps and what each needs, then asks where to start, with
// options that fit where this repo already is (nothing yet, an audit, a playground part-way through).
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { findAuditText, journey, listPlaygrounds } from "@open-mic/core";
import { PINNED_FILE } from "@open-mic/runta";
import { inWindow, MESSAGE_STYLE } from "./window-note.ts";

export interface WelcomeFacts {
  repo: string;
  auditDone: boolean;
  /** The repo's playgrounds, newest first, with a few words on where each stands. */
  playgrounds: Array<{ name: string; where: string }>;
  signedIn: boolean;
  onPlaygroundComputer: boolean;
}

export function welcomeFacts(repo: string, signedIn: boolean, describe: (name: string) => string): WelcomeFacts {
  return {
    repo,
    auditDone: Boolean(findAuditText(repo)),
    playgrounds: listPlaygrounds(repo).map((name) => ({ name, where: describe(name) })),
    signedIn,
    onPlaygroundComputer: existsSync(PINNED_FILE),
  };
}

const option = (label: string, description: string) => ({ label, description });

/** Where to start, by where the repo already is; the first option is the recommended one. */
function options(f: WelcomeFacts) {
  const more = option("Tell me more", "How it works, what it costs, and where your agent and keys go");
  const latest = f.playgrounds[0];
  if (latest) return [option(`Carry on with ${latest.name} (Recommended)`, latest.where), option("Test something new", "A new playground: another thing that must never go wrong"), more];
  if (f.auditDone) return [option("Plan the tests (Recommended)", "From what the audit found: goals, tasks and simulated users"), option("Show the audit again", "The short summary"), more];
  return [
    option("Audit my agent first (Recommended)", "Free, no account, a few minutes: what is risky and what is worth testing"),
    option("Test my agent now", "Say what must never go wrong; I write the plan"),
    more,
  ];
}

export function welcomeGuide(f: WelcomeFacts) {
  if (f.onPlaygroundComputer) return { guide: "This is the playground computer: call rounds_guide instead and follow it." };
  const keys = inWindow() ? "In the panel on the right: your move is always at the top" : "open-mic login and open-mic keys, in your terminal";
  const state = f.playgrounds.length
    ? `Playgrounds here: ${f.playgrounds.map((p) => `${p.name} (${p.where})`).join(", ")}.`
    : f.auditDone
      ? "The audit is done; no tests yet."
      : "Nothing has run yet.";
  const guide = [
    "The user just opened Open Mic. Reply with exactly this, in this order, and nothing before it:",
    "",
    "**Open Mic** tests your AI agent against simulated users, fixes what fails, and opens a pull request.",
    "",
    `You're on **your laptop**, in \`${basename(f.repo)}\`. ${state}${f.signedIn ? " You're signed in to Runta." : ""}`,
    "",
    "| Step | What happens | Needs |",
    "|---|---|---|",
    ...journey(keys).map((j) => `| ${j.step} | ${j.what} | ${j.needs} |`),
    "",
    "Nothing is spent until you approve a plan and its budget. And you won't have to sit and watch: once the rounds start I move to Runta with this conversation, so you can log off and come back whenever you like.",
    "",
    `Then ask with AskUserQuestion, question "Where do you want to start?", these options in this order: ${JSON.stringify(options(f))}.`,
    "",
    "After their answer:",
    "- Audit: call scan_repo and follow its guide.",
    "- Test (now, or something new): ask in one line what must never go wrong, then call start_playground and follow its guide.",
    "- Plan the tests: call start_playground with a name from the audit's top risk, and follow its guide.",
    "- Carry on: call start_playground with that playground's name; it says where it stands.",
    "- Show the audit again: the summary from .open-mic/audit/audit.md in a few lines, and each finding with what tested it (findings.json), then ask the same question without that option.",
    "- Tell me more: four bullets, then ask the same question without that option:",
    "  your agent runs on its own Runta computer whose network reaches only its LLM hosts, and its keys never go inside it (Runta adds them on the way out);",
    "  a second Runta computer runs me for the rounds, so they keep going when your laptop sleeps, and a private page shows every conversation;",
    "  costs: Runta credits for the computers, and your agent's own LLM calls; the simulated users and the judge run on me, so they need no key; you set a budget and I ask before going past it;",
    "  keys are typed only in the panel (or open-mic login / open-mic keys), hidden, never in this chat.",
    MESSAGE_STYLE,
  ].join("\n");
  return { ...f, guide };
}
