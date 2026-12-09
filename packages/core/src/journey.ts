// The journey in five steps (SPEC §5.10): the welcome in Claude Code and the panel (before the audit) show the same
// list, so the user sees it even when Claude Code condenses a message.
export interface JourneyStep {
  step: string;
  what: string;
  needs: string;
}

/** `keys`: where signing in and the key happen (the panel, or open-mic login / open-mic keys in a terminal). */
export const journey = (keys: string): JourneyStep[] => [
  { step: "1 Audit", what: "Your agent, read: leaked keys, outside hosts, risky tools, what to test", needs: "nothing" },
  { step: "2 Plan", what: "Goals, tasks and simulated users, for you to approve", needs: "nothing" },
  { step: "3 Sign in + key", what: keys, needs: "a free Runta account ($50 in credits)" },
  {
    step: "4 Runta",
    what: "On the playground computer: your agent on its own locked-down computer, tested and fixed round after round until it passes",
    needs: "the budget you set",
  },
  { step: "5 Pull request", what: "The fixes and a report, opened from your GitHub account", needs: "gh signed in on this laptop (optional)" },
];
