# How a run goes

Five steps. The first three happen on your laptop; the rounds happen on Runta; the result lands on GitHub.

![Your laptop, two computers on Runta, and a pull request on GitHub](architecture.svg)

## 1. Audit

**Where:** your laptop. **Needs:** nothing.

Claude Code reads your agent's repo and writes `.open-mic/audit/audit.md`. It leads with three findings:

| Finding | What is checked |
| --- | --- |
| Leaked secrets | Key formats in the files git would commit, the whole git history, and `.env` files git does not ignore. Always shown masked. |
| Outside hosts | Every host your agent really calls, apart from its LLM. |
| Token waste | What the code says about cost: whether instructions are cached, whether something changes inside them, big tool outputs, and how many tools are offered. |

Every claim comes with a file and a line. The audit ends with two to four goals the tests could cover.

## 2. Plan

**Where:** your laptop. **Needs:** nothing.

Claude Code turns what must never go wrong into a plan: **goals**, the **tasks** that probe them, the **simulated users** who bring those tasks, and a brief for every **outside service** your agent calls. It also writes `open-mic.yaml` (how to install and start your agent) and a small adapter script that passes messages to it.

You confirm the plan in [the plan form](the-plan-form.md). Until then nothing is spent.

## 3. Runta

**Where:** your laptop. **Needs:** a Runta account and your agent's LLM key.

You run `open-mic login` and `open-mic keys`. Claude Code then starts two computers:

- the **playground computer**, where Claude Code itself moves to run the rounds;
- the **agent computer**, locked down, where your agent is installed from your repo.

Before any round, it checks the setup in three small steps: it installs your agent, sends it a few scripted lines, then runs one full test with a simulated user and the judge.

## 4. Rounds

**Where:** Runta. **Needs:** nobody watching.

Every round, each task is played by its simulated user, plus a few shuffled pairs. The [judge](the-judge.md) grades each conversation. Claude Code reads every failure, fixes what was your agent's fault in your agent's code, and commits. Then the next round runs.

The rounds stop when the pass rate reaches your target, or when your budget is spent. See [rounds and fixes](rounds-and-fixes.md).

Then comes one last round, the **token round**. Open Mic measures what your agent really sent to its LLM, Claude Code decides what to change so a conversation costs less, and the tests run again to show the cost before and after. A change stays only if the tests still pass. See [the token round](rounds-and-fixes.md#the-token-round).

While it runs, [the watch page](the-watch-page.md) shows everything in a browser.

## Nobody has to watch

This is the part people miss. The rounds do not run on your laptop, and neither does Claude Code: when they start, Claude Code itself moves to the playground computer on Runta and takes the conversation you had with it along. So nothing is waiting on your machine, your terminal or you.

- **Log off.** `open-mic logoff` closes the window. The tests, the fixes and the commits carry on with the laptop shut.
- **Come back.** `open-mic` in the same repo finds the run and opens the same window on it, with Claude Code where it had got to.
- **Or just look.** [The watch page](the-watch-page.md) shows the run live from any browser.

Come back in ten minutes or tomorrow morning; it makes no difference to the run. The two computers keep going until the run is finished and you run `open-mic shutdown`.

## 5. Pull request

**Where:** GitHub.

A branch named `open-mic/<playground>` with one commit per round, each holding only the fixes to your agent's code. The pull request's text is the report: the score per round, tokens and cost per task before and after, the failures that remain and who was to blame. It is opened from your own GitHub account.

**When the repo isn't yours,** the fixes go to a fork on your GitHub, and the pull request opens there. The plan says so before anything runs. The original owners see nothing unless you press **Send to the owners** in the Mac app.

Nothing of Open Mic's own is committed. The plan, the audit, the adapter and the results stay in your folder, where git ignores them. See [what it leaves in your repo](your-repo.md).
