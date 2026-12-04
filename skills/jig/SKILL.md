---
name: jig
description: "Run a task through a jig flow: pick the flow, track its steps, prove the result."
disable-model-invocation: true
argument-hint: "<task, with how you will know it is done>"
---

# jig

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file. CLI: `node "<root>/bin/jig.mjs"`, written `jig` in flows. Atoms: `<root>/atoms/`, flows: `<root>/skills/jig/flows/`, roles: `<root>/skills/jig/references/roles/` (tier and effort in `references/roles.md`).

## Non-negotiables
- **Evidence.** Label each claim measured, inferred (`file:line`) or guess (what would confirm it). Run what you can observe; never hand the human a check you could run.
- **hitl by default.** Reversible work proceeds unasked; settle a fork by an experiment. A real product or taste choice goes to the human as text in your reply, with a recommendation, then wait (atom `questions`).
- **afk** when the human is away or said not to wait, or in `afk-mode`: take your recommended default and keep going; the final report lists each question, the option taken and the alternative.
- **Always wait** before force-pushing a shared branch, deploying, deleting data or branches you did not create, messaging people, merging, publishing.
- **Context window.** Bulk reading goes to a subagent with pointers; you own its output.

## Before the first step
Restate the goal, the done check (can pass or fail; none given: propose one), the proof you will show and the constraints. Pick the flow (`custom-flow` when none fits or the work is large and cross-cutting). Copy its numbered steps verbatim into a todo list; a step you skip stays as `skip: <reason>`.

## While working
- A step that names an atom: read `<root>/atoms/<name>.md` first. Read also an atom whose trigger in the index below matches your next action.
- When a step names an agent `jig:<name>`, spawn that agent type with your brief: goal, scope, file pointers. Its model, effort and ground rules are in `<root>/agents/<name>.md`; a host without plugin agents spawns a subagent whose prompt begins `Read <root>/agents/<name>.md and <root>/skills/worker/SKILL.md and follow them.`. Its report starts with `STATUS:`; act on the status, check its Evidence, and treat Not checked as unproven.
- When a step names a role, spawn a subagent whose prompt begins `Read <root>/skills/jig/references/roles/<name>.md and follow it.`, then your brief: goal, scope, file pointers, and the paths of the atoms it must read. Do not read the role file yourself. Its tier and effort are in `references/roles.md`; run `jig tiers` once per session for the models of each tier; no mapping for this agent: pick the model that fits the tier description in `references/tiers.md`. OpenCode's `task` tool takes no model: pass `subagent_type: jig-<tier>`. Review what it returns; do not pass its text through.
- Code crossing a function boundary: `flows/module-design.md` first.
- **App control**: a tool that starts the app, acts as the user on elements they see, replays a named use case from the project's behavior catalog and takes screenshots. Pick it by environment; use the app's own runtime and port. None: `skip: no app control`.
- **A check never takes the user's focus** (keyboard, mouse, a window they watch): headless, or an unactivated window behind others. A check that must take it: hitl asks first; afk skips it, finishes the rest, runs `jig skip-verify --level <what ran> --why "the check would take the user's screen"` and ends the report with the checks left and whether to run them now.
- **Where the app runs**: never in a checkout where another agent writes meanwhile; a lone writer uses its own. Otherwise a slot (`jig slot show <n> <branch>`, skill `jig-slots`), which shows commits only: commit first.
- A hook denial: fix the cause it names, never work around it.

## Atoms
<!-- atoms:start -->
**Process**
- `automate-repeats`: Apply to any non-trivial edit, migration, analysis or check: build the tool that does it or proves it (codemod, script, generator) so a reviewer can rerun it
- `autonomy`: Apply when you are about to ask the human 'should I do X?' or to stop and wait
- `context-window`: Apply when context fills up: large outputs, long files, repeated reads, fan-out work
- `lessons-to-checks`: Apply when you catch yourself writing the same instruction a second time, or see a recurring correction or review finding
- `questions`: Apply before you ask the human anything, or when you interview them about a plan: look facts up, settle observable forks by experiment, ask only real choices
- `small-steps`: Apply to multistep work and to how you stack commits and merge requests
- `writing-for-agents`: Apply when you write or edit text an agent runs on: a skill, a flow, an atom, a role, AGENTS.md or CLAUDE.md

**Design**
- `design-it-twice`: Apply when facing a novel module interface, data shape or architectural decision with no precedent in the codebase, or when a new requirement lands in an existing design
- `do-less`: Apply when sizing a change, adding an option or abstraction, or sequencing an addition
- `domain-model`: Apply when writing stateful logic, designing types, naming a new field or term, or when code branches a lot on the same shape
- `module-depth`: Apply before you write code that crosses a function boundary: a new or changed signature, exported type or module surface
- `one-way`: Apply when introducing a new API, abstraction or way of doing a task while old ones exist: migrate every caller and delete the old way in the same wave
- `patterns`: Apply when designing a module interface with two or more variants, or when untangling complex code: a switch on type, an instanceof chain, duplicated conditional creation, an import cycle
- `shared-state`: Apply when concurrent actors, modules or runs might write the same file, key, branch or state object, or when a command must survive crashes and retries
- `system-edges`: Apply when wiring validation, error handling, adapters or imports across modules
- `ux`: Apply when you build, review or attack UI: components, markup, styles, screens

**Code**
- `comments`: Apply when you add, keep or review a code comment
- `dead-code`: Apply when deleting code believed unused, or reviewing a diff that leaves an export, file or branch nothing reaches
- `docs`: Apply when writing, editing or reviewing a Markdown document (README, docs, ADR, glossary)
- `effects`: Apply when writing or reviewing reactive code (Vue, React, Solid, signals, stores)
- `tests`: Apply when you write, change, keep or review a test
- `typescript`: Apply when reading or editing TypeScript

**Proof**
- `change-impact`: Apply before you change code other code depends on
- `evidence`: Apply to every claim in a reply or report
- `prove-shippable`: Apply after completing a task, before declaring done: verify against the real artifact, not a proxy, a self-report or 'it compiles'
- `root-causes`: Apply when debugging
- `why-this-number`: Apply before you trust, report or act on a measured number: a speedup, a regression, a latency, a throughput, an eval score

**Review**
- `reader-cost`: Apply when shaping or reviewing code that is hard to trace
- `smells`: Apply when judging whether a hunk is a code smell
<!-- atoms:end -->

## Flows
<!-- flows:start -->
- `afk-mode`: work unattended toward a checkable done condition, or turn a queue of tasks into a stack of merge requests the human lands.
- `break-it`: attack a feature in the running app and report reproduced bugs (bug bash), one breaker subagent per screen or claim.
- `bug-fix`: reproduce, find the root cause, fix, prove.
- `custom-flow`: no flow fits, or the work is large and cross-cutting: frame it, design its workflow, run each unit as an experiment, leave a decision trail.
- `deepening`: find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks.
- `diagnose`: find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix.
- `eval`: measure how a change to an atom, flow or skill changes agent behavior before you keep it.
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
Every code-changing flow ends with `flows/mr.md`. Someone else's merge request: skill `jig-review`, mode `review`. The improvement loop, when asked: `references/loop.md`.

## Reply
Follow the flow's `Reply:`. Name each atom that changed a decision and the decision.
