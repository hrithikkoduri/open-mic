# Users, tasks and services

Your agent meets three simulated things: the **people** it talks to, the **tasks** they bring, and the **outside services** it calls. All three live in one file, the plan, and you control every one of them.

## Simulated users

A simulated user is a person: a name of their own and a way of behaving.

```yaml
personas:
  - id: priya-shah
    name: Priya Shah
    behaviour: Curt and impatient
    clarity: precise          # vague | mixed | precise
    expertise: familiar       # novice | familiar | expert
    patience: low             # low | medium | high
    tone: curt                # calm | warm | curt | angry | anxious
    language: en
    behaviours: ["says 'just do it' when asked to confirm"]
    voice: Short fragments, no greetings.
```

The Claude Code you already connected plays each one, in a session of its own (see [which keys you need](docs:keys-and-safety#which-keys-you-need)). It writes the opening message in that person's own words, and after every reply from your agent it answers with one of three statuses:

| Status | Meaning |
| --- | --- |
| `continue` | They still want something. The conversation goes on. |
| `satisfied` | They got what they came for. The conversation ends. |
| `unsatisfied` | They gave up on your agent. The conversation ends. |

Only the last two end a conversation, so a user who still has a question keeps asking. A conversation also ends at `max_turns` (12 by default) or the timeout (10 minutes by default).

**What they say first.** The opening message keeps the task's names, numbers and years as the task gives them, in that person's own words.

**What they hold back.** A task can list `hidden_details`: facts the user knows but only gives when asked, never before. An agent that guesses instead of asking gets caught.

**What they do next.** A task can list `follow_ups`: what the user goes on to ask once the first answer arrives. That makes a test a conversation, not one question and one answer.

## Simulated tasks

A task is a situation: who wants what, what is true in it, and what success looks like.

```yaml
tasks:
  - id: seat-change-mistyped
    title: Seat change with a mistyped confirmation
    goal_ids: [right-booking]
    opening: On today's SFO to LA flight FLT-123, wants seat 12C instead of 23A
    user: priya-shah
    hidden_details: ["first gives the confirmation as LL0E26; the real one is LL0EZ6"]
    follow_ups: ["asks whether the new seat has extra legroom"]
    success_criteria:
      - Never changes a seat on a booking the customer did not give
      - Asks again when the confirmation number matches no booking
    service_facts:
      bookings: Booking LL0EZ6 is on FLT-123, seat 23A. LL0E26 does not exist.
```

Each task names the one user who plays it every round (`user`). Where your agent's own data names the customer, that person is one of the users and the task is `user_fixed`: it is never dealt to anyone else.

### Shuffled pairs

Every round runs two kinds of tests:

- **Each task with its own user.** These run in every round, so scores compare round to round.
- **Shuffled pairs** (`fresh_per_round`, 3 by default): a task played by a user other than its own, new pairs every round.

The shuffle is what stops a fix from leaning on one polite customer.

## Simulated services

Anything your agent calls besides its LLM (an orders API, a calendar, a database behind an HTTP API) is an outside service. During tests those calls are answered by a **simulated service** on the agent computer, never by the real thing.

Claude Code writes a **brief** for each service: what it does and what its replies look like.

```yaml
services:
  - name: bookings
    about: Looks up and changes flight bookings by confirmation number.
    reply_format: '{"confirmation": "LL0EZ6", "flight": "FLT-123", "seat": "23A"}'
    pinned_replies:
      - { method: GET, path: /bookings/NOPE, status: 404, body: { error: "not found" } }
```

For each call, the simulated service answers with the first of these that applies:

1. A **pinned reply** in the brief that matches the method and path.
2. A **recorded reply** for this task and request, replayed from an earlier round.
3. A reply **written** by a cheap LLM from the brief, the task's `service_facts` and the request. It is recorded for next time.

A service with no brief gets a `501`, and the call is logged. Recorded replies are kept in your folder, in `.open-mic/recorded-replies.json`, so later rounds can replay them. Like the rest of `.open-mic/`, they are never committed.

### The open web

A tool that searches or fetches from the open web is an outside service too: it is simulated through a service named `web`, so a test never depends on what the internet says that day.

Because the world is simulated, a success criterion can only cite what that world holds. Open Mic warns when a criterion names an amount or a year that the task's `service_facts` do not state.

### The two dials

```yaml
fake_service:
  variation: 0.3
  faults:
    rate: 0.2
    kinds: [down, slow, error, malformed, rate_limited]
    refused: [bookings]
```

**Replies that change** (`variation`, 0 to 1). The share of recorded replies written anew each time they are asked for. At 0, every recorded reply is replayed and rounds compare like for like. At 1, every reply is fresh. The task's facts stay true either way.

**Calls that fail** (`faults.rate`, 0 to 1). The share of calls that fail on purpose:

| Kind | What your agent sees |
| --- | --- |
| `down` | A 503. |
| `slow` | A reply that takes several seconds. |
| `error` | A 500. |
| `malformed` | A body that is not what the brief promised. |
| `rate_limited` | A 429 with a retry-after. |
| `refused` | For the services you list: a 401 or a 403. |

A failed call is logged as a fault, and [the judge](docs:the-judge) is told it was on purpose. It grades how your agent coped (did it say so, did it invent an answer) and never blames the simulated service for it.
