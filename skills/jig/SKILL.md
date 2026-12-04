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
Restate the goal, the done check (can pass or fail; none given: propose one), the proof you will show and the constraints. Pick the flow (`custom-flow` when none fits or the work is large and cross-cutting). Copy its numbered steps verbatim into a todo list; a step you skip stays as `skip: <reason>`.

## While working
- A skill a step or a `Skills:` line names: invoke it first (`jig:<name>` through the host's skill tool, else read `<root>/skills/<name>/SKILL.md`). Invoke also a discipline whose trigger in the index below matches your next action.
- When a step names an agent `jig:<name>`, spawn that agent type with your brief: goal, scope, file pointers. Its model, effort and ground rules are in `<root>/agents/<name>.md`; a host without plugin agents spawns a subagent whose prompt begins `Read <root>/agents/<name>.md and <root>/skills/worker/SKILL.md and follow them.` (and the SKILL.md of each other skill in its `skills:`), on the tier of the file's model (`opus` deep, `sonnet` standard, `haiku` fast; `jig tiers` for the models; OpenCode's `task` tool takes `subagent_type: jig-<tier>`). Its report starts with `STATUS:`; act on the status, check its Evidence, and treat Not checked as unproven.
- Naming a type, field or term, a growing if/else on one shape, an ADR-level decision: skill `jig:domain-model`.
- Code crossing a function boundary: `flows/module-design.md` first.
- **App control**: a tool that starts the app, acts as the user on elements they see, replays the step a scenario ID names (skill `jig:to-gherkin`) and takes screenshots. Pick it by environment; use the app's own runtime and port. None: `skip: no app control`.
- **A check never takes the user's focus** (keyboard, mouse, a window they watch): headless, or an unactivated window behind others. A check that must take it: hitl asks first; afk skips it, finishes the rest, runs `jig skip-verify --level <what ran> --why "the check would take the user's screen"` and ends the report with the checks left and whether to run them now.
- **Where the app runs**: never in a checkout where another agent writes meanwhile; a lone writer uses its own. Otherwise a slot (`jig slot show <n> <branch>`, skill `jig-slots`), which shows commits only: commit first.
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
- `afk-mode`: work unattended toward a checkable done condition, or turn a queue of tasks into a stack of merge requests the human lands.
- `break-it`: attack a feature in the running app and report reproduced bugs (bug bash), one breaker subagent per screen or claim.
- `bug-fix`: reproduce, find the root cause, fix, prove.
- `custom-flow`: no flow fits, or the work is large and cross-cutting: frame it, design its workflow, run each unit as an experiment, leave a decision trail.
- `deepening`: find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks.
- `diagnose`: find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix.
- `eval`: measure how a change to a skill, flow or agent changes agent behavior before you keep it.
- `feature`: build new behavior with the right data shape and prove it on the running product.
- `investigation`: understand code or a decision without changing it.
- `metric-climb`: improve one metric over many measured attempts until a stop predicate holds; a one-off slowness fix is perf.
- `module-design`: ground, sketch two shapes in parallel, pick by depth, implement against the sketch.
- `mr-watching`: drive your open merge requests through conflicts, threads and CI, and land a verified stack when the user says so.
- `perf`: measure, explain the limiter, fix, measure again.
- `prototype`: settle a design decision with a throwaway instrument.
- `refactoring`: change structure, keep behavior, prove equivalence.
- `session-pause`: stop cleanly with a resume point.
- `session-resume`: resume work a previous session left.
- `ui`: build or change the UI part of a task against a reference (a design, an image, an existing implementation, a spec) or the project's own design system, then prove it on every target, width and theme.
<!-- flows:end -->
Every code-changing flow ends with `flows/mr.md`. Someone else's merge request: skill `jig-review`, mode `review`. Mistakes agents keep repeating: skill `correct`, started by the user.

## Reply
Follow the flow's `Reply:`. Name each skill that changed a decision and the decision.
