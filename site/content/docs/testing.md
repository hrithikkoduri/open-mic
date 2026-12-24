# What happens in a test

Your agent talks to customers who aren't real, over and over, and gets fixed between rounds.

## Who talks to it

Simulated customers, each with a manner of their own: rushed, vague, pushy or very precise. Each one wants something, and may hold back a detail your agent should ask for.

They keep talking until they get what they came for, or give up. Every round they also swap requests, so a fix can't rely on one easy customer.

## What it can touch

Nothing real. Your agent runs on a computer of its own that can reach its AI model and nothing else. Calls to other services, like bookings or email, get simulated answers.

You can make those services fail or answer slowly on purpose, to see how your agent copes.

## How it is graded

A judge reads each conversation and everything your agent did, and checks it against the rules in your plan. It says what went wrong and whose fault it was: your agent's, or the test's.

A test that couldn't run doesn't count against your agent.

## How it gets fixed

After each round, Claude Code or Codex reads the failures, fixes your agent's code and saves the changes. Then the next round begins.

It can't make the tests easier. Once you confirm the plan, what they check is locked.

## When it stops

- Your agent passes 9 of 10 tests, or the share you chose.
- Your spending limit is reached.
- Two rounds bring no progress. Then it asks you.

At the end, one more round tries to make each conversation cheaper. Those changes stay only if your agent still passes.
