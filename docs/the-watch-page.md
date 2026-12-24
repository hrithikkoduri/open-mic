# The watch page

Every run has a page for the browser. It shows the run as it happens, and replays it afterwards.

[Watch the demo run](https://open-mic.dev/demo/)

![The watch page during a round: Claude Code's work, the live conversation, the round's tests and the code changes](watch-page.png)

## Getting the link

```bash
open-mic link
```

The link holds a secret token. Anyone with the link can watch; nobody without it can. The page is served by the playground computer on Runta, so it works while your laptop is closed.

## What is on it

| Where | What |
| --- | --- |
| **Left** | The score: tests passing this round and every round before it, the spend against your budget, each goal with its tests, and the two computers. |
| **Middle left** | Claude Code's work, as it happens: what it said, what it ran, what it committed. |
| **Middle right** | The conversation: the simulated user and your agent, turn by turn, with your agent's tool steps and the verdict. A **Services** tab beside it lists every call your agent made to an outside service in that test: what was sent, and what the simulated service answered. The same calls also show under the reply they belong to. |
| **Below** | The round's tests, one card each. Click any of them to read that conversation. |
| **Right** | The changes: each round's commit, the files it touched, and the diff. A fix to a test itself shows here too, with its reason. |

## Token economics

Under **Spent**, in the score column, "Token economics" opens a drawer. Adding `?tokens` to the page's address opens it too. It shows:

- what the run has spent;
- your agent's spending, kept apart from the testing's own (the simulated users, the simulated services, the judge);
- what one conversation with your agent costs, round by round;
- every test, with the tokens sent, the share that came from cache, the tokens back and the cost;
- after the token round: two before-and-after bars for one conversation, and the list of what was measured;
- the result of Runta's token-saving measurement, if you opted in to it.

The number that carries over to production is what one conversation with your agent costs. The testing's cost stays behind with the tests.

## Live and replay

While a run is going, the page refreshes itself every two seconds. A live conversation is acted out in order: each step, then the reply writing itself in, then the verdict. When a test ends, the page stays on it for nine seconds so the verdict can be read, then moves to the test the run is on.

A finished run plays back like a recording, with a timeline along the bottom:

| Control | Does |
| --- | --- |
| `space` | Play or pause. |
| `←` `→` | Jump back or forward. |
| Click or drag the timeline | Go to that moment. |
| `1×` `2×` `4×` `8×` | Speed. |

Long waits are shortened in a replay, so a run of an hour plays in a few minutes.
