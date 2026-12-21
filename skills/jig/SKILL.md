---
name: jig
description: "Run a task through a jig flow: pick the flow, track its steps, prove the result."
disable-model-invocation: true
argument-hint: "<task, with how you will know it is done>"
---

# jig

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file. CLI: `node "<root>/bin/jig.mjs"`, written `jig` in flows. Skills: `<root>/skills/`, flows: `<root>/skills/jig/flows/`, agents: `<root>/agents/` (index in `references/roles.md`).

## Non-negotiables
- **Evidence.** Label each claim measured, inferred (`file:line`) or guess (what would confirm it). Run what you can observe; never hand the human a check you could run.
- **hitl by default.** Reversible work proceeds unasked; settle a fork by an experiment. A real product or taste choice goes to the human as text in your reply, with a recommendation, then wait (skill `jig:worker` (Questions)).
- **afk** when the human is away or said not to wait, or in `afk-mode`: take your recommended default and keep going; the final report lists each question, the option taken and the alternative.
- **Always wait** before force-pushing a shared branch, deploying, deleting data or branches you did not create, messaging people, merging, publishing.
- **Context window.** Bulk reading goes to a subagent with pointers; you own its output.

## Before the first step
Restate the goal, the done check (can pass or fail; none given: propose one), the proof you will show and the constraints. Pick the flow, and its variant when one fits (variant `feature/custom-flow` for an epic, when none fits or the work is large and cross-cutting). Copy the numbered steps of what you picked verbatim into a todo list; a step you skip stays as `skip: <reason>`.

## While working
- A skill a step or a `Skills:` line names: invoke it first (`jig:<name>` through the host's skill tool, else read `<root>/skills/<name>/SKILL.md`). Invoke also a discipline whose trigger in the index below matches your next action.
- Spawn named agents with goal, scope and paths. Without plugin agents start the brief with `Read <root>/agents/<name>.md and <root>/skills/worker/SKILL.md and follow them.` Include its other `skills:`. Use the file's tier (opus pro, sonnet balanced, haiku fast, OpenCode `jig-<tier>`). Respect human choices and host limits. Default effort: setup and collection medium, implementation high, complex design and disputed judgments highest advertised for that model (`jig tiers --effort <level>`). Inherit fixed effort. Check `STATUS:` and evidence. `notChecked` stays unproven.
- Naming a type, field or term, a growing if/else on one shape, an ADR-level decision: skill `jig:domain-model`.
- Code crossing a function boundary: `flows/feature/module-design.md` first.
- **App control** starts the app on its own runtime and port, drives visible controls, replays scenario IDs (skill `jig:to-gherkin`) and takes screenshots. Unavailable: `skip: no app control`.
- **Never take focus.** Check headless or behind other windows. Otherwise hitl asks, afk runs other checks, records `jig skip-verify --level <what ran> --why "would take focus"` and reports pending checks.
- **Where the app runs**: a lone writer's checkout or a committed slot (`jig slot show <n> <branch>`, skill `jig-slots`), never alongside another writer.
- A hook denial: fix the cause it names, never work around it.

## Disciplines
<!-- disciplines:start -->
- `code`: Apply when writing, reading or reviewing TypeScript, reactive code or a code comment, or code that is hard to trace or smells
- `design`: Apply before code crosses a function boundary, for a novel interface or data shape, state that several actors write, or a change other code depends on
- `do-less`: Apply when sizing a change, adding an option, API or abstraction, or deleting code believed unused
- `docs`: Apply when writing a Markdown document or text an agent runs on: README, docs, ADR, a skill, a flow, AGENTS.md or CLAUDE.md
- `domain-model`: Apply when naming a type, field or term, when an if/else grows on one shape, or for an ADR-level decision
- `prove`: Apply to every claim, when debugging, before you trust a number and before you declare a task done
- `tests`: Apply when you write, change, keep or review a test
- `ux`: Apply when you build, review or attack UI: components, markup, styles, screens
- `worker`: Apply when you work a step of a jig task: scope, facts and questions, autonomy, context, small steps, and the report every jig agent ends with
<!-- disciplines:end -->

## Flows
<!-- flows:start -->
- `afk-mode`: work unattended toward a checkable done condition, or a queue as a stack of merge requests; also a metric climbed over many attempts, and pausing or resuming a session.
- `bug-fix`: reproduce, find the root cause, fix, prove; also a cause found without a fix, and slowness.
- `factory-lite`: run a narrow ticket with intact proof.
- `factory`: drive a ticket through the factory blueprint in one coordinator session via role subagents.
- `feature`: build new behavior with the right data shape, or change structure (refactoring, deepening, a new interface, a design fork, large cross-cutting work), and prove it on the running product.
- `investigation`: understand code or a decision without changing it; also measure how a change to a skill, flow or agent changes agent behavior.
- `mr-watching`: drive your open merge requests through conflicts, threads and CI, and land a verified stack when the user says so.
- `ui`: build or change the UI part of a task against a reference or the project's design system and prove it on every target, width and theme; also a bug bash on a feature.
<!-- flows:end -->
Every code-changing flow ends with `flows/mr.md`. Someone else's merge request: skill `jig-review`, mode `review`. Mistakes agents keep repeating: skill `correct`, started by the user.

## Reply
For implementation tasks, prepare `report.json` per `docs/ui-proof.md` (Acceptance page) in the conversation language. Deliver the HTML from UI proof or, without UI, `jig report --lang en|ru`. Progress views are on request.

Follow the flow's `Reply:`. Name each skill that changed a decision and the decision. Every "verified" or "passes" quotes the command and the lines it printed that prove it.
