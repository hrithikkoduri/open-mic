# The watch page

Every run has a page for the browser. It shows the run as it happens, and replays it afterwards.

[Watch the demo run](https://open-mic.dev/demo/)

![The watch page's results: each round's score, the goals and the measures](watch-page.png)

## Getting the link

```bash
open-mic link
```

The link holds a secret token. Anyone with the link can watch; nobody without it can. The page is served by the playground computer on Runta, so it works while your laptop is closed.

## What is on it

| Place | What |
| --- | --- |
| **Live** | The conversation going on now, turn by turn, with your agent's tool calls and the result, and the round's tests beside it. Click any of them to read it. **Services** lists every call your agent made to an outside service, and what the simulated one answered. |
| **Results** | Every round's score, whether each goal holds, how the tests did on each measure, and what was fixed. Every square is a test: click it to read that conversation. |
| **Report** | Once the run is over: what the audit caught, how your agent was tested, what was fixed and what is left. **Download PDF** saves it. The link opens here after a run. |

**Claude Code** and **Changes**, at the top, open its work as it happens and each round's commits with their diffs.

## Token economics

Under the tests, "Where it went" opens a drawer. Adding `?tokens` to the page's address opens it too. It shows:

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
