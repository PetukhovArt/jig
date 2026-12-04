---
name: prove
description: "Apply to every claim, when debugging, before you trust a number and before you declare a task done."
user-invocable: false
metadata:
  kind: discipline
---

# Prove

## Evidence

- Label every claim: **measured** (you ran it and saw the output), **inferred** (follows from code you read, cite `file:line`), **guess** (neither; say what would confirm it).
- A finding without `file:line` or a reproduction is an opinion. Report it separately, marked as such.
- If a fact can be observed by running something, run it. Do not ask the human to check it.
- Paste failing-then-passing output verbatim when you claim a fix. A green build alone proves only that it builds.
- Empty searches and skipped sources are findings too. Say what you looked for and did not find, and why a source was skipped.
- Never fabricate a link, a citation, a command output or a transcript reference.
- When a verification fails, suspect the observation method first (wrong instance, stale build, wrong port), then the system.

## Prove shippable

- Check the real thing: drive the running app as its user, run the command, read the stored value, open the produced file. A bug fix is proven by the same reproduction going from red to green on the same surface.
- A proxy is not proof: "the build passes", "the types check", "the subagent said done", "the test I wrote passes" without having seen it fail.
- When the check fails, suspect the observation method before the system: right instance, fresh build, right branch, right port.
- Make the check rerunnable: a saved UI scenario, a script or a test, so the next person proves it in one command.

## Root causes

- Reproduce first. No reproduction, no fix: build a feedback loop that goes red on the bug.
- Ask "why" until you reach a wrong decision in the code, not a place where the wrong value merely shows up.
- Instrument instead of guessing: log or trace the value at each hop until you see where it first goes wrong.
- After a restart or reload, suspect persisted state (storage, cache, config, a stale build) before the code.
- A guard (null check, retry, clamp) is a fix only if the state it handles is legitimate. Otherwise find what produced the state.
- Fix every instance of the same mistake, not only the one reported.
- Two fixes that share a premise failed the same check: write the premise in one sentence and test it with an observation that would come out differently if it were false. If it is false, remove the assumption from the code (the duty one part was given, the state two parts share) instead of writing a third fix.
- A bug outside the main path, cheap to recover from, whose fix adds code: record it as a known risk instead. Exceptions: data loss or corruption, security, a broken system invariant.

## Why this number

- Ask "why is it not twice as good?" and name the limiter from a profile or a trace, not from intuition.
- Rule out confounders: errors that made work skip, caching, dead code paths, an untuned baseline, a different machine or build mode, noise.
- Keep the run count and the spread with the number. One run is an anecdote.
- Measure the same scenario before and after, on the same machine, in the same mode (production build when production matters).
- A number without a baseline and a delta is not a result.
- Performance work follows the order: don't do it, don't repeat it, do less, do it later, do it while the user is not looking, do it concurrently, do it cheaper.

## Automate repeats

- Do one unit by hand to learn the shape. Then write the codemod or script, run it, and diff its result against your hand-made unit. Ten similar edits by hand mean you skipped this.
- An analysis ("which callers still use the old API") is a script whose output you paste, not a list you typed. Keep the script in the merge request or its description.
- Naming this section as the reason for a decision with no script, codemod or generator in the diff means you did not apply it.
