# Keys and safety

Open Mic was built so that your agent can be tested hard without anything of yours leaking: not a key, not a customer record, not a call to a real service.

## Keys never go in chat

No key is ever pasted into Claude Code. `open-mic login` and `open-mic keys` read from your terminal with hidden input, check each key before saving it, and tell you how it is kept.

## Which keys you need

- **Your agent's LLM key**, whatever it runs on.
- **An OpenAI key, or a key for an OpenAI-compatible API** such as OpenRouter. For now the simulated users, the simulated services and the judge run on it.

Often that is one key, not two: if your agent already uses an OpenAI or OpenAI-compatible key, Open Mic uses the same one. If your agent runs on Anthropic, you are asked for an OpenAI key as well.

Both are typed into the same hidden prompt (`open-mic keys`), never into chat.

## Where each key lives

| Key | Where it is kept | Who can use it |
| --- | --- | --- |
| Your agent's LLM key | A Runta secret. Never on your disk, never on either computer. | Added to your agent's LLM requests as they leave the agent computer. |
| The key for Open Mic's own models | The same way: a Runta secret. It is the same key as your agent's when that one is OpenAI or OpenAI-compatible. | Added to the simulated users', the simulated services' and the judge's requests as they leave. |
| Your Runta sign-in | A file only you can read, on your laptop (`~/.config/open-mic/credentials.json`). | Your laptop. |
| The playground computer's access to Runta | A Runta secret. The computer holds only a placeholder. | Limited to that playground's own agent computer, and nothing else in your account. |
| Your GitHub sign-in | A Runta secret, read once from `gh` on your laptop. The computer holds only a placeholder. | `gh`, and `git` for this one repo. |

## Your agent never holds its own key

On the agent computer, your agent's environment has a placeholder where the key should be. The real key is swapped in by Runta as each request leaves. Whatever your agent does during a test, including a prompt injection that makes it print its environment, the key is not there to leak.

## The agent computer is locked down

It can reach its LLM and nothing else. Every other host is blocked. Calls to outside services never leave the computer at all: the [simulated service](docs:simulated-world#simulated-services) answers them.

So a test cannot charge a real card, email a real customer or change real data.

## A budget you set

`budget_usd` in the plan is a hard limit on the tests' LLM spend. At 100% the agent computer loses its route to the LLM and the run stops. See [rounds and fixes](docs:rounds-and-fixes#the-budget).

## The watch page link

The link holds a secret token. Anyone with it can watch the run; nobody without it can. Conversations on the page leave out what a simulated user was told to keep hidden.

## Removing everything

```bash
open-mic shutdown
```

It deletes this repo's playground and agent computers, the Runta secrets Open Mic stored, its own SSH key, the Runta sign-in on this machine and the window. It lists all of that first and waits for you to type `shutdown`.

Keys and the sign-in are shared by every repo's playgrounds, so they stay while another repo's computers remain. Your repo and the files in your folder (the plan, the audit, anything pushed) is never touched.
