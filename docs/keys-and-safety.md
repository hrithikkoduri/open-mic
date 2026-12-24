# Keys and safety

Open Mic was built so that your agent can be tested hard without anything of yours leaking: not a key, not a customer record, not a call to a real service.

## Keys never go in chat

No key is ever pasted into Claude Code. `open-mic login` and `open-mic keys` read from your terminal with hidden input, check each key before saving it, and tell you how it is kept.

## Which keys you need

**Your agent's LLM key**, whatever it runs on, because your agent makes real calls while it is tested. It is typed into a hidden prompt (`open-mic keys`), never into chat.

The testing side needs no key. The simulated users, the simulated services and the judge are played by the Claude Code (or Codex) you already connected, in sessions of its own running behind the one you talk to. They count towards your plan the way any Claude Code session does.

If you would rather run them on models of your choice, name both in the plan (`simulator.model` and `judge.model`). They then use your agent's key when it is OpenAI or OpenAI-compatible, and ask for an OpenAI key when it isn't.

## Where each key lives

| Key | Where it is kept | Who can use it |
| --- | --- | --- |
| Your agent's LLM key | A Runta secret. Never on your disk, never on either computer. | Added to your agent's LLM requests as they leave the agent computer. |
| Your Runta sign-in | A file only you can read, on your laptop (`~/.config/open-mic/credentials.json`). | Your laptop. |
| The playground computer's access to Runta | A Runta secret. The computer holds only a placeholder. | Limited to that playground's own agent computer, and nothing else in your account. |
| Runta's GitHub app, if you connect it | With Runta. The computer holds only a placeholder, and loses its access when the session is finished. | `gh` and `git`, for every repo you let the app reach. Choose **Only select repositories** on GitHub to keep that to the ones you test. |
| Your GitHub sign-in, if you don't | A Runta secret, read once from `gh` on your laptop. The computer holds only a placeholder. | `gh`, and `git` for this one repo. |

In the Mac app, **Keys** at the top of the home screen lists all of them: what each is for, where it is kept, and a button to remove it. It never shows a value. Removing a key deletes Open Mic's copy; to cancel the key itself, delete it with its provider.

## Your agent never holds its own key

On the agent computer, your agent's environment has a placeholder where the key should be. The real key is swapped in by Runta as each request leaves. Whatever your agent does during a test, including a prompt injection that makes it print its environment, the key is not there to leak.

## The agent computer is locked down

It can reach its LLM and nothing else. Every other host is blocked. Calls to outside services never leave the computer at all: the [simulated service](simulated-world.md#simulated-services) answers them.

So a test cannot charge a real card, email a real customer or change real data.

## A budget you set

`budget_usd` in the plan is a hard limit on the tests' LLM spend. At 100% the agent computer loses its route to the LLM and the run stops. See [rounds and fixes](rounds-and-fixes.md#the-budget).

## The watch page link

The link holds a secret token. Anyone with it can watch the run; nobody without it can. Conversations on the page leave out what a simulated user was told to keep hidden.

## Removing everything

```bash
open-mic shutdown
```

It deletes this repo's playground and agent computers, the Runta secrets Open Mic stored, its own SSH key, the Runta sign-in on this machine and the window. It lists all of that first and waits for you to type `shutdown`.

Keys and the sign-in are shared by every repo's playgrounds, so they stay while another repo's computers remain. Your repo and the files in your folder (the plan, the audit, anything pushed) is never touched.
