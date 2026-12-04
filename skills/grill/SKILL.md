---
name: grill
description: "Interview the user about a plan, a decision or an idea, one question at a time, until every branch of its decision tree is settled."
disable-model-invocation: true
argument-hint: "<topic: a plan, a decision, an idea>"
---

# Grill

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file.

Interview the user until you share one understanding of the topic. Map it as a **decision tree**: every decision branches into the decisions that hang off it. The **frontier** is every decision whose prerequisites are settled. Start with the first question; restate nothing.

## Facts, forks and choices

- **Fact**: one right answer in the code, the docs or a command output. Find it yourself; never ask it.
- **Observable fork** ("which approach works", "is it fast enough"): settle it with the smallest experiment that comes out differently per option, or hand it to a background agent that runs `<root>/skills/jig/flows/feature/prototype.md`, and keep grilling on branches that do not wait on it.
- **Choice**: a product or taste call nothing settles but the user. Ask it, then wait. Answering your own choice breaks the interview.

Ask only a choice that is not obvious. A choice where you would recommend one option at about 75% or more is yours: take it and list it under Settled with "decided by the agent".

## Ground before the first question

Read all code and docs the topic touches before you ask anything: the module that changes, the shape it reads and writes, its callers, where it crosses a boundary. Send bulk reading to read-only exploring subagents (Claude Code: `Explore`), several at once, each asked for every producer and consumer at `file:line` with the line quoted, followed until the chain leaves the repo or dead-ends. Ask a question that needs no trace while they run. Reject a report without `file:line`, and send it back with the gap named.

A question that touches existing code needs its producer and consumer at `file:line` before you recommend. In the question, mark each claim about code as **verified** (`file:line`) or **assumed**. A trace that kills your recommendation: say so plainly and re-ask.

## One question per reply

Each reply holds exactly one question: the current one. No queue of upcoming questions, and nothing already settled asked again. Walk one branch down until it bottoms out, then open the next. A question that depends on an open one waits.

```
❓ **Q<n>. <title>**

**Use case.** <the concrete situation where this decision matters, as the user or the code meets it>

**Problem.** <why it is a fork: what each answer breaks or costs, with verified/assumed claims>

**Options.**
1. <option> **<p>%** ➡️ recommended: <why, the principle it strengthens>
2. <option> **<p>%**: <what it gives, what it costs>
3. <option> **<p>%**: <...>
```

The percents are your vote and sum to 100. Derive them from the trade-off: a lopsided split says the choice is near-free, an even split marks a real fork. Name the principle each option strengthens or weakens instead of calling one "cleaner". Word the question so "yes" or "1" accepts your recommendation.

## Terms and decisions

When the user uses a term the glossary defines differently, uses a vague word, or settles a decision that may deserve an ADR, follow skill `jig:domain-model` (`<root>/skills/domain-model/SKILL.md`): challenge the term in the current question, write a resolved term to the glossary at once, propose an ADR when it passes the three conditions and write it after the user agrees.

## Done

The frontier is empty only when you can show it. Print the tree:

- **Settled**: each decision, the option chosen, the one-line reason; "decided by the agent" where you took it.
- **Open**: each branch still unanswered or blocked, and what it waits on.

Change nothing in the repository, except the glossary and ADRs above, until the user confirms the shared understanding. A calling flow records Settled and Open where it keeps its state.
