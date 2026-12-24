<div align="center">

# jig

**Guardrails for AI coding agents.**<br/>
Your agent can't finish a turn with a type error in its files, and can't open a merge request for a UI change nobody has seen working.

[![CI](https://github.com/PetukhovArt/jig/actions/workflows/ci.yml/badge.svg)](https://github.com/PetukhovArt/jig/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![node](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json) [![Claude Code plugin](https://img.shields.io/badge/Claude_Code-plugin-D97757.svg)](.claude-plugin/plugin.json)

</div>

Agents are good at writing code and bad at noticing when they broke something. A prompt that says "run the type checker" works until the context gets compacted, or until the model decides this one time it doesn't matter. jig moves those rules out of the prompt and into hooks and a small CLI. If a tool can check it, the tool checks it, every time. The model is left with the judgment calls.

## What you get

- Hooks enforce checks whether the agent remembers or not. Adding an `eslint-disable` or `@ts-ignore` is refused outright. A new or reworded comment is refused so the reason goes into the code or commit message, and a new test case gets bounced once with the test rules before the agent tries again. At the end of every turn, tsc, ESLint, stratum and your own checks run over the files that session touched, keeping the turn open on any error.
- Before a merge request, `jig pre-mr` requires a replayed use case and a screenshot for each changed UI component, or a written reason why there are none.
- Code plans the review from the diff, finders check 17 angles (bugs, security, architecture, ADRs, spec, tests), and a judge on a different model keeps a finding only with a quoted initiator, path and effect. Re-reviews read only new commits and update every open thread, and `jig-review-cycle` clears the review queue in one pass. Changes to the review process are tested against reference merge requests before shipping ([review](docs/review.md)).
- Works on legacy codebases: ESLint only checks changed lines, tsc only checks touched files, and stratum starts from a baseline so old violations don't block work.
- After three blocks in a row, a gate stops blocking and logs the repeat so the agent never loops on it. Edit hooks have a 300 ms budget (p95) and the end-of-turn gate has 20 s for 20 files, tracked in [benchmarks](docs/evals.md#benchmarks).
- Supports parallel agents: each task can get its own worktree, finished branches can run in a slot with a dedicated dev server and ports, each session checks only its own files, and heavy checks serialize instead of competing.
- `afk-mode` logs every decision during overnight runs, and a separate agent cross-checks that log against `git log` before you read the summary.
- Every refusal, block and crash is logged. `/jig:correct` reads repeated failures, past user corrections and review threads, and proposes turning each repeat into a type, lint or test proven on the real mistake; nothing changes until you approve (or run `/loop 7d /jig:correct` in proposal-only mode).
- Evals run the same tasks with and without the plugin, and rule changes go through the [`eval`](skills/jig/flows/investigation/eval.md) flow before staying.
- Subagent roles are tiered by cost: fast models prune comments and post threads, stronger ones judge findings and designs.
- Ships as a single Node 20+ CLI with no runtime dependencies and writes only `.jig/` in your project.

## Who it's for

The core works on events, files and checks without assuming a specific agent, language or framework. In practice it is built for **Claude Code, TypeScript and frontend** apps (web, Electron, Tauri and monorepos), combining deterministic gates, [stratum](https://github.com/PetukhovArt/stratum) boundary checks, `module-design` sketches, live UI verification and two-model code review. Other languages plug in through custom `checks`, other agents through an adapter, and team workflows through a [process adapter](docs/review-cycle.md#process-adapter).

| | works today | needs an extension |
| --- | --- | --- |
| agent | Claude Code, Codex CLI, Grok Build, OpenCode | Cursor needs an adapter ([agents](docs/agents.md)) |
| language | TypeScript, JavaScript, Vue; C# for the comment, test and suppression gates | anything, through a `checks` entry ([configuration](docs/configuration.md)) |
| project | web, Electron and Tauri apps, monorepos | backends, CLIs, libraries: everything except UI proof |
| platform | Windows, macOS, Linux; GitLab and GitHub | |

## Quick start

You need Claude Code 2.1.275 or later.

```text
/plugin install jig --marketplace PetukhovArt/jig
/jig-init
/jig <task>
```

`/jig-init` looks at your project, asks only what it can't figure out on its own, writes `.jig/config.jsonc` and runs `jig doctor` to check the result.

<details><summary><b>Install from a shell</b></summary>

```text
claude plugin marketplace add PetukhovArt/jig
claude plugin install jig@petukhovart
```

Then run `/jig-init` in your project. `node "<plugin root>/bin/jig.mjs" doctor` shows the config, each tool and anything missing.

</details>

## Usage

The hooks need nothing from you. Once `.jig/config.jsonc` names your tools, every edit and every turn goes through them ([hooks and gates](docs/hooks.md)).

### Just use [`/jig`](skills/jig/SKILL.md)

It's the only command you really need to remember. Use it for anything that deserves care, and tell it how you'll know the work is done:

```text
/jig the camera list flickers when a filter changes. reproduce it first, then fix and prove it in the app.
```

```text
/jig i'm going to bed. move every caller of the sync store to the async one, behavior unchanged.
```

It repeats the task back with a done check, picks a flow and puts the flow's steps in the todo list. Every flow that changes code finishes the same way ([`mr`](skills/jig/flows/mr.md)): it reviews its own diff, proves the UI, runs `jig pre-mr` and opens the merge request.

<!-- flows:start -->

<details><summary><b>All 8 flows and their 12 variants</b></summary>

| flow | for |
| --- | --- |
| [afk-mode](skills/jig/flows/afk-mode.md) | work unattended toward a checkable done condition, or a queue as a stack of merge requests; also a metric climbed over many attempts, and pausing or resuming a session. |
| [afk-mode/metric-climb](skills/jig/flows/afk-mode/metric-climb.md) | improve one metric over many measured attempts until a stop predicate holds; a one-off slowness fix is perf. |
| [afk-mode/session-pause](skills/jig/flows/afk-mode/session-pause.md) | stop cleanly with a resume point. |
| [afk-mode/session-resume](skills/jig/flows/afk-mode/session-resume.md) | resume work a previous session left. |
| [bug-fix](skills/jig/flows/bug-fix.md) | reproduce, find the root cause, fix, prove; also a cause found without a fix, and slowness. |
| [bug-fix/diagnose](skills/jig/flows/bug-fix/diagnose.md) | find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix. |
| [bug-fix/perf](skills/jig/flows/bug-fix/perf.md) | measure, explain the limiter, fix, measure again. |
| [factory-lite](skills/jig/flows/factory-lite.md) | run a narrow ticket with intact proof. |
| [factory](skills/jig/flows/factory.md) | drive a ticket through the factory blueprint in one coordinator session via role subagents. |
| [feature](skills/jig/flows/feature.md) | build new behavior with the right data shape, or change structure (refactoring, deepening, a new interface, a design fork, large cross-cutting work), and prove it on the running product. |
| [feature/custom-flow](skills/jig/flows/feature/custom-flow.md) | an epic, large cross-cutting work, or no flow fits: frame it, design its workflow, delegate each unit as an experiment, leave a decision trail. |
| [feature/deepening](skills/jig/flows/feature/deepening.md) | find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks. |
| [feature/module-design](skills/jig/flows/feature/module-design.md) | ground, sketch two shapes in parallel, pick by depth, implement against the sketch. |
| [feature/prototype](skills/jig/flows/feature/prototype.md) | settle a design decision with a throwaway instrument. |
| [feature/refactoring](skills/jig/flows/feature/refactoring.md) | change structure, keep behavior, prove equivalence. |
| [investigation](skills/jig/flows/investigation.md) | understand code or a decision without changing it; also measure how a change to a skill, flow or agent changes agent behavior. |
| [investigation/eval](skills/jig/flows/investigation/eval.md) | measure how a change to a skill, flow or agent changes agent behavior before you keep it. |
| [mr-watching](skills/jig/flows/mr-watching.md) | drive your open merge requests through conflicts, threads and CI, and land a verified stack when the user says so. |
| [ui](skills/jig/flows/ui.md) | build or change the UI part of a task against a reference or the project's design system and prove it on every target, width and theme; also a bug bash on a feature. |
| [ui/break-it](skills/jig/flows/ui/break-it.md) | attack a feature in the running app and report reproduced bugs (bug bash), one breaker subagent per screen or claim. |

</details>

<!-- flows:end -->

## Skills

`/jig` calls `jig-review`, `jig-slots` and `jig-task-status` by itself when a step needs them. You can also run any skill on its own:

```text
/jig-review https://gitlab.example.com/team/app/-/merge_requests/412 --post
```

```text
/loop 2h /jig-review-cycle
```

The model can start some of them on its own, because a flow, an agent or a schedule needs them. The others run only when you type them ([why](docs/flows.md#who-starts-a-skill)).

<!-- skills:start -->

<details><summary><b>All 14 skills</b></summary>

| skill | started by | what it does |
| --- | --- | --- |
| [`/correct`](skills/correct/SKILL.md) | you | Find the mistakes agents keep repeating in this repository and make each one impossible: a structure, a type, a lint or a test, proven on a real past mistake; prose last. |
| [`/grill`](skills/grill/SKILL.md) | you | Interview the user about a plan, a decision or an idea, one question at a time, until every branch of its decision tree is settled. |
| [`/jig`](skills/jig/SKILL.md) | you | Run a task through a jig flow: pick the flow, track its steps, prove the result. |
| [`/jig-explain`](skills/jig-explain/SKILL.md) | you | Explain the current topic visually: pseudocode, call trees, file trees, diagrams. |
| [`/jig-init`](skills/jig-init/SKILL.md) | you | Set jig up for this project, or settle it after the project changed: discover tools by the jig catalog, ask the user only what code cannot know, write an explicit .jig/config.jsonc, set up the tools the user chose with their own commands, propose the personal UI driver commands, then run jig doctor. |
| [`/jig-review`](skills/jig-review/SKILL.md) | you or the model | Review a diff with finders and a separate judge. Mode review: someone else's merge request, threads, re-review. Mode pre-mr: your own diff before the merge request. |
| [`/jig-review-cycle`](skills/jig-review-cycle/SKILL.md) | you or the model | Review every merge request awaiting you, or one of them: post the threads, record the verdict. |
| [`/jig-slots`](skills/jig-slots/SKILL.md) | you or the model | Give a task its own git worktree, or show a finished branch in a slot with a warm dev server. |
| [`/jig-task-status`](skills/jig-task-status/SKILL.md) | you | Keep a reviewable decision trail of a long or unattended run: one TSV row per decision, step or question, and an HTML page built from it on demand. |
| [`/jig-video`](skills/jig-video/SKILL.md) | you or the model | Record a narrated demo video of a change by driving the app. Only when the user asks for a video, demo or screencast. |
| [`/jig-visual-mr`](skills/jig-visual-mr/SKILL.md) | you or the model | Write and publish the current branch's merge request description from the jig template (goal, reviewer notes, diagrams, evidence). |
| [`/to-gherkin`](skills/to-gherkin/SKILL.md) | you or the model | Writing acceptance: Gherkin scenarios or an HP/ALT/EXC list. |
| [`/to-spec`](skills/to-spec/SKILL.md) | you | Turn the current conversation and the code into a spec (a PRD), without interviewing the user. |
| [`/to-tickets`](skills/to-tickets/SKILL.md) | you or the model | Split a plan or epic into vertical-slice tickets. |

</details>

<!-- skills:end -->

## How it's built

The lower layers come first: an agent that breaks the build gets nothing out of a clever plan, and the lower layers also last longest. The upper layers get thinner with each model release as models take over more planning, so jig keeps them small ([more](docs/agents.md#the-harness-pyramid)).

```text
       evolution       journal, /jig:correct                 ┐
     orchestration     /jig, flows, review, decision trail   │ thin: models catch up here
        context        skills loaded when they apply         ┘
     verification      gates, tsc, ESLint, stratum, UI proof ┐
        safety         no suppressions, rules for comments   │ solid: worth the effort
       execution       worktrees, slots with a running app   ┘
```

Any rule a tool can enforce lives in a hook rather than a prompt, so the model can't skip it, argue with it or forget it after compaction ([hooks and gates](docs/hooks.md)). Module layers and boundaries live in a [stratum](https://github.com/PetukhovArt/stratum) config and run on every edit.

For UI changes, passing unit tests aren't enough: the agent launches the real app and drives it as a user would through whatever app control tool the environment provides (such as agent-view, a browser DevTools client or computer use). Changed screens are compared against their reference across every target, width and theme in the project matrix, and `jig pre-mr` checks the receipts ([UI proof](docs/ui-proof.md)).

Review splits discovery from judgment: finders search for problems aggressively, each with its own angle, and a judge on a different model keeps only what it can prove on quoted lines so one model's blind spot can't confirm itself. Severity comes from a closed list where `Important` blocks merge ([review](docs/review.md)).

Instead of a giant system prompt, rules live in nine short discipline skills with a one-line trigger each, loaded only when the task matches.

## Disciplines and agents

Disciplines are those short rules: skills the model or an agent loads when their trigger matches, indexed in [`skills/jig/SKILL.md`](skills/jig/SKILL.md). Agents are the subagents flows start, each with its model and effort ([more](docs/flows.md)).

<!-- disciplines:start -->

<details><summary><b>All 9 disciplines</b></summary>

| discipline | apply |
| --- | --- |
| [code](skills/code/SKILL.md) | when writing, reading or reviewing TypeScript, reactive code or a code comment, or code that is hard to trace or smells |
| [design](skills/design/SKILL.md) | before code crosses a function boundary, for a novel interface or data shape, state that several actors write, or a change other code depends on |
| [do-less](skills/do-less/SKILL.md) | when sizing a change, adding an option, API or abstraction, or deleting code believed unused |
| [docs](skills/docs/SKILL.md) | when writing a Markdown document or text an agent runs on: README, docs, ADR, a skill, a flow, AGENTS.md or CLAUDE.md |
| [domain-model](skills/domain-model/SKILL.md) | when naming a type, field or term, when an if/else grows on one shape, or for an ADR-level decision |
| [prove](skills/prove/SKILL.md) | to every claim, when debugging, before you trust a number and before you declare a task done |
| [tests](skills/tests/SKILL.md) | when you write, change, keep or review a test |
| [ux](skills/ux/SKILL.md) | when you build, review or attack UI: components, markup, styles, screens |
| [worker](skills/worker/SKILL.md) | when you work a step of a jig task: scope, facts and questions, autonomy, context, small steps, and the report every jig agent ends with |

</details>

<!-- disciplines:end -->

<!-- roles:start -->

<details><summary><b>All 29 agents</b></summary>

| agent | model / effort | when |
| --- | --- | --- |
| [jig:breaker](agents/breaker.md) | sonnet/high | jig break-it only: attacks a running screen. |
| [jig:composer](agents/composer.md) | sonnet/medium | jig-review only: writes one expanded comment. |
| [jig:deepener](agents/deepener.md) | opus/high | jig-review and deepening only: proposes a deepening. |
| [jig:design-judge](agents/design-judge.md) | opus/high | jig ui flow only: judges a blind before/after design pack. |
| [jig:env-ready](agents/env-ready.md) | sonnet/medium | prepares the stand. |
| [jig:examiner](agents/examiner.md) | opus/medium | jig factory only: writes hidden scenarios. |
| [jig:finder](agents/finder.md) | opus/high | jig-review only: finds candidates in one partition. |
| [jig:fixer](agents/fixer.md) | sonnet/high | jig mr-watching only: triages review threads. |
| [jig:implementer](agents/implementer.md) | opus/high | jig factory only: builds an approved plan. |
| [jig:journal-auditor](agents/journal-auditor.md) | sonnet/medium | jig afk-mode only: audits an unattended run. |
| [jig:judge](agents/judge.md) | opus/high | jig-review only: judges candidates. |
| [jig:learning-triage](agents/learning-triage.md) | opus/high | jig factory only: sorts one improvement note. |
| [jig:lite-env-ready](agents/lite-env-ready.md) | sonnet/medium | prepares Lite fixtures. |
| [jig:lite-implementer](agents/lite-implementer.md) | opus/high | builds a Lite plan. |
| [jig:lite-planner](agents/lite-planner.md) | opus/high | plans narrow tickets. |
| [jig:lite-reviewer](agents/lite-reviewer.md) | sonnet/high | reviews alone. |
| [jig:lite-verifier](agents/lite-verifier.md) | sonnet/high | checks Lite acceptance. |
| [jig:module-sketcher](agents/module-sketcher.md) | opus/high | jig module-design only: sketches one interface. |
| [jig:outcome-checker](agents/outcome-checker.md) | opus/medium | jig-review only: rechecks earlier findings. |
| [jig:planner](agents/planner.md) | opus/high | jig factory only: plans a ticket. |
| [jig:poster](agents/poster.md) | haiku/low | jig-review-cycle only: posts as told. |
| [jig:referee](agents/referee.md) | opus/high | jig coliseum only: cross-judges candidates. |
| [jig:review-cycle-pass](agents/review-cycle-pass.md) | sonnet/high | jig-review-cycle only: runs one pass. |
| [jig:review-runner](agents/review-runner.md) | opus/medium | jig-review and pre-review: runs one review. |
| [jig:splitter](agents/splitter.md) | opus/high | jig factory only: splits a task. |
| [jig:test-reviewer](agents/test-reviewer.md) | sonnet/medium | jig-review only: finds wrong or redundant tests. |
| [jig:triage](agents/triage.md) | opus/high | jig factory only: routes a ticket. |
| [jig:ui-reviewer](agents/ui-reviewer.md) | opus/high | jig ui flow only: reviews UI against its reference. |
| [jig:verifier](agents/verifier.md) | sonnet/high | runs acceptance checks. |

</details>

<!-- roles:end -->

## Agents

Adapters exist for Claude Code (the plugin's hooks), Grok Build (it reads the same plugin hooks), Codex CLI (`jig hooks codex --install`) and OpenCode (`jig hooks opencode --install`). The core doesn't depend on the agent, so a Cursor adapter can be added ([what each agent lets a plugin do](docs/agents.md)).

## Docs

[Hooks and gates](docs/hooks.md) · [Configuration](docs/configuration.md) · [UI proof](docs/ui-proof.md) · [Review](docs/review.md) · [Review cycle](docs/review-cycle.md) · [Flows, skills and agents](docs/flows.md) · [Commands](docs/commands.md) · [Agents](docs/agents.md) · [Factory roles](docs/factory.md) · [Project rules](docs/project-rules.md) · [Evals and benchmarks](docs/evals.md) · [Issues](docs/issues.md) · [Changelog](CHANGELOG.md)

MIT © Artem Petukhov
