// The plan, where it is confirmed: what is tested, who talks to the agent, when it stops, and the button. Every task is
// one click further, in the Plan tab.
import { useState } from "react";
import type { WatchRun } from "@open-mic/core";
import { money } from "@watch/view.ts";
import { Aim, Flag, People } from "./icons.tsx";
import type { GithubStep } from "./live.ts";
import { GithubLogo } from "./logos.tsx";
import { Scored, type Measured } from "./Scored.tsx";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Rohan, Marisol and Tom talk to it"; an older plan's users have no names, so they are counted. */
function whoTalks(personas: WatchRun["personas"]): string {
  const names = personas.flatMap((p) => (p.behaviour ? [p.name.split(" ")[0]] : []));
  if (names.length !== personas.length || names.length > 4) return `${plural(personas.length, "simulated user")} talk${personas.length === 1 ? "s" : ""} to it`;
  return names.length === 1 ? `${names[0]} talks to it` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} talk to it`;
}

/** Where the fixes go, before anything is made: a fork of someone else's repo is public when the repo is. */
function whereTo(g: GithubStep): { text: string; note: string } | undefined {
  if (g.mine) return { text: `The fixes come back as a pull request on ${g.target ?? g.repo}`, note: "Your repo" };
  if (g.mine === false) return { text: "This repo isn't yours, so the fixes go to a fork on your GitHub", note: g.public ? "Public" : "Private" };
  return undefined; // can't be told yet: it is found out when GitHub is connected
}

export function PlanCard({
  run,
  github,
  measures,
  onMeasures,
  onConfirm,
  onRead,
}: {
  run: WatchRun;
  github?: GithubStep;
  measures?: Measured;
  onMeasures(m: Measured): void;
  onConfirm(): Promise<void>;
  onRead(): void;
}) {
  const [confirming, setConfirming] = useState(false);
  const to = github && whereTo(github);
  return (
    <section className="plan-card">
      <h2>Here's the plan. Nothing runs until you confirm.</h2>
      <ul>
        {run.goals.map((g) => (
          <li key={g.id}>
            <Aim />
            <span>{g.text}</span>
            <em>{plural(run.tasks.filter((t) => t.goal_ids.includes(g.id)).length, "test")}</em>
          </li>
        ))}
        <li>
          <People />
          <span>{whoTalks(run.personas)}</span>
          <em>Simulated users</em>
        </li>
        <li>
          <Flag />
          <span>
            Stops at {Math.round(run.target * 100)}% passing, or {money(run.budget.limit_usd).replace(/\.00$/, "")} spent
          </span>
          <em>Your limits</em>
        </li>
        {to && (
          <li>
            <GithubLogo size={15} />
            <span>{to.text}</span>
            <em>{to.note}</em>
          </li>
        )}
      </ul>
      {measures && (
        <>
          <h3>How every test is scored</h3>
          <Scored measures={measures} onChange={onMeasures} />
        </>
      )}
      <footer>
        <button className="btn" onClick={onRead}>
          See every test
        </button>
        <button
          className="btn primary"
          disabled={confirming}
          onClick={async () => {
            setConfirming(true);
            await onConfirm();
          }}
        >
          {confirming ? "Starting…" : "Confirm and start"}
        </button>
      </footer>
    </section>
  );
}
