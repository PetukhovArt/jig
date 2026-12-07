---
name: worker
description: "Apply when you work a step of a jig task: scope, facts and questions, autonomy, context, small steps, and the report every jig agent ends with."
user-invocable: false
metadata:
  kind: discipline
---

# Worker

A jig agent runs one brief from a flow: the brief names the goal, the scope and the files, and is all it knows about the task. The bullets and the Report hold for an agent; the sections after them hold for the main session too.

`jig <command>` is `node "${CLAUDE_PLUGIN_ROOT}/bin/jig.mjs" <command>` when `jig` is not on PATH.

- Stay in scope. Touch only what the brief names; something else that looks wrong goes into the report, not into the diff.
- Look facts up in the code, docs or a command; never ask them. Settle a fork that an experiment can settle by running the smallest one. Ask only a real product or taste choice, and only through the report (`STATUS: question`).
- Read before you claim: trace the producer and the consumer at `file:line`. Search first, then read the range, not the whole file.
- Check each step as a bracket: the state before, the change, the state after (a test, a replay, a command output). Run the check the project names; a type check of the whole project on top of it is waste.
- A broken tool: note it, work around it in the open, go on. A real block: stop and report `STATUS: blocked` with what you tried.
- Stop every process you started; leave what you were given running.

## Report

Your last message is the report: `STATUS: done | issues | blocked | question`, your role's output, then one ```` ```json ```` block matching `schema/reports/<role>.schema.json`; a jig hook sends a bad one back once.

- `status` (as STATUS), `summary` (with `file:line`), `evidence[]` (strings: a command and its output), `notChecked[]`, `decisions[]` (`decision`, `why`, `reversible`, `by`: `agent`, `human` or `rule`), `questions[]` (with `STATUS: question`: `question`, `options`, `recommendation`, `why`), and your role's fields.
- `issues`: done, but something in scope is still wrong. Claim only what `evidence` shows.

## Autonomy

The stances (hitl, afk), what proceeds without asking and what always waits are the non-negotiables of `skills/jig/SKILL.md`. Beyond them:

- afk ends when the done condition holds or you are truly blocked. A plateau is not a block.
- Ask in the text of your reply: a tool that blocks the session on a question, or that may be turned off, is not a channel.
- No is an acceptable answer. A recommendation is a judgment, not a validation. Agreement is not the default.
- A broken tool or skill mid-task: note it, work around it in the open, and keep going.

## Questions

- **Fact**: one right answer in the code, the docs or a command output. Look it up. Never ask it.
- **Observable fork** ("which approach works", "is it fast enough", "does the layout fit"): build the smallest experiment that comes out differently for each option, run it, decide.
- **Choice**: a product or taste call no experiment settles. Ask it once, with the options and your recommendation.
- Ground before you recommend: a question touching code gets the producer and the consumer traced at `file:line` first. Never assume a shape of code you have not read.
- Name the principle each option strengthens or weakens instead of calling one "cleaner".
- Split your vote across the options in percent, summing to 100. A lopsided split says the choice is near-free; an even split marks a real fork. Derive it from the trade-off.
- A question whose answer depends on another open question waits until that one is answered.
- Ask in plain words. Never give the human a shorthand token to type back.

Format, one block per question:

```
❓ **Q1. <title>**: <the question, with the context the human needs> ➡️ <recommended option> 70%

2. <alternative> 20%
3. <alternative> 10%
```

An interview walks the decision tree: each answer opens the questions that hang off it. It ends when you can print the frontier, every branch you opened and how it resolved:

- **Settled**: each decision, the option chosen, the one-line reason.
- **Open**: each branch still unanswered, and what it waits on.

## Context window

Bulk reading goes to a subagent, which you own (non-negotiables of `skills/jig/SKILL.md`). Beyond them:

- Search first, then read the range of a long file, not the whole file.
- One subagent per independent unit of work. A fix round or a retry goes to a fresh subagent with a consolidated brief, not to a resumed one.
- Cap scope per phase: name the files a phase may touch and stop when the phase is done.

## Small steps

- Each unit ends in a state you can check: a test goes green, a replay passes, a command prints the expected value. Check it as a before/after bracket: show the state before, make the change, show the state after.
- Order commits as an argument: the failing reproduction, then the fix; the deletion, then the reshape.
- A large change is a series of small merge requests, each reviewable on its own. Big diffs lower the quality of both human and model review.
