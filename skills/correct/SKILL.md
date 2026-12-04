---
name: correct
description: "Find the mistakes agents keep repeating in this repository and make each one impossible: a structure, a type, a lint or a test, proven on a real past mistake; prose last."
disable-model-invocation: true
argument-hint: "[--days <n>] [<a mistake you just corrected>]"
---

# Correct

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file.

The user keeps correcting agents in this repository for the same mistakes. Change the repository so the next agent cannot make them. A schedule may start this (`/loop 7d /jig:correct`); then no user is present: propose, apply nothing.

## 1. Collect

Read the sources yourself, not a summary of them. Default window 14 days.
- `node "<root>/bin/jig.mjs" correct inputs [--days <n>]`: reverts and fixups in git, and the user's follow-up messages from this repository's host sessions (Claude Code transcripts; another host gives none, say so).
- `node "<root>/bin/jig.mjs" loop [--days <n>]`: what jig's own hooks and gates blocked again and again.
- Review threads on the user's merge requests of the window, through the forge commands in `<root>/skills/jig/references/forge.md`.
- The instruction files agents read (`CLAUDE.md`, `AGENTS.md`, rule files) and their table `Rule → enforced by` (step 4), and workaround comments or suppressions in the code.
- The argument: a mistake the user just named counts as one occurrence.

## 2. Group into classes

A class is one mistake with one cause, seen at least twice (two messages, two threads, a message and a revert). Per class: the occurrences with their source (session id and date, commit, thread link), what the agent did, what was expected. A correction about taste or one task's scope is not a class. A jig block that the agent then fixed is a class only when it costs turns again and again; the fix is to make the right path the obvious one, not to drop the block.

## 3. Fix each class at the highest level that works

1. **Architecture**: one owner, one way, internals not importable, so the wrong code has nowhere to go.
2. **Type**: the bad state cannot be written.
3. **Lint, hook or CI check** whose error names the file, type or function to use instead. When the pattern is already common, fail only on new occurrences.
4. **Test.**
5. **Prose** last, for a rule that needs judgment: put it where agents read it first and add an example of the failure.

A structural fix replaces the instruction: the instruction was the symptom, so delete it. A new check proves itself: show it fails on the real past mistake (check out the old commit, or replay the change), then passes on the fixed code. A rule the evidence shows wrong is removed, not tightened.

A UI miss (a broken layout, a screen off its reference, a missing state, a raw element where a shared component exists, a screen that does not fit its neighbors) becomes an eval case first, then a check: the project's lint, else a `jig ui` check, else a line in `flows/ui.md`. A new UI check starts in observe mode (reported, never blocking) until it ran clean on real branches.

A class that only jig itself can fix (a gate, a flow, a hook of the plugin) is not a change to this repository: draft an issue for jig and ask before posting it.

## 4. The table

Keep one table in the instruction file agents read first:

```markdown
| Rule | Enforced by |
| --- | --- |
| <the rule in one line> | <the lint rule, type, test or "prose: CLAUDE.md"> |
```

A rule that is already in the table and recurs moves one level up. A rule whose mistake is now impossible by structure leaves the table.

## 5. Apply

Show the classes, each with its occurrences, the level and the change, and wait for the user's go (all, some, none). Then one commit per class: the fix, its proof, the table row. Verify each commit with the project's checks for the changed files.

## Reply

Per class: the mistake, the occurrences, the fix and its level, the proof (`file:line`, the check failing on the old code), the commit. Then the classes rejected or deferred and why, and the sources that gave nothing.
