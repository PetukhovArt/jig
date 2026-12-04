<div align="center">

# jig

**Guardrails for AI coding agents.**<br/>
Your agent can't finish a turn with a type error in its files, and can't open a merge request for a UI change nobody has seen working.

[![CI](https://github.com/PetukhovArt/jig/actions/workflows/ci.yml/badge.svg)](https://github.com/PetukhovArt/jig/actions/workflows/ci.yml) [![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![node](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json) [![Claude Code plugin](https://img.shields.io/badge/Claude_Code-plugin-D97757.svg)](.claude-plugin/plugin.json)

</div>

Agents are good at writing code and bad at noticing when they broke something. A prompt that says "run the type checker" works until the context gets compacted, or until the model decides this one time it doesn't matter. jig moves those rules out of the prompt and into hooks and a small CLI. If a tool can check it, the tool checks it, every time. The model is left with the judgment calls.

## What you get

- **Checks that run whether the agent remembers or not.** Adding an `eslint-disable` or `@ts-ignore` is refused outright. A new or reworded comment is refused every time, so the reason goes into the code or the commit message. A new test case gets bounced once along with the rules for it, so the agent has to think before trying again. At the end of every turn, tsc, ESLint, stratum and your own checks run over the files that session touched, and an error keeps the turn open.
- **UI changes proven in the app.** Before a merge request, `jig pre-mr` wants a replayed use case and a screenshot for each changed component, or a written reason why there are none.
- **A review that proves every finding.** Code plans the review from the diff. Finders hunt across 17 angles: bugs, security, architecture, ADRs, the spec, tests. A judge on a different model keeps a bug only with a quoted initiator, path and effect. A re-review reads only the new commits and gives every open thread a status, and `jig-review-cycle` clears your whole review queue in one pass. Each change to the review process has to pass reference merge requests before it ships ([review](docs/review.md)).
- **Works on an old codebase.** ESLint only looks at the lines the agent changed and tsc only at the files it touched. stratum starts from a baseline, so old violations don't block anyone.
- **Gets out of the way.** After three blocks in a row the gate stops blocking and writes it down, so the agent never loops on it. Edit hooks have a 300 ms budget (p95), the end-of-turn gate 20 s for 20 files, and the [benchmarks](docs/evals.md#benchmarks) check both.
- **Several agents at once.** Each task can get its own worktree. Finished branches can be shown in a slot with its own dev server and ports. Each session's gate only looks at its own files, and heavy checks take turns instead of all running at once.
- **Overnight runs you can check in the morning.** `afk-mode` keeps a log of every decision, and a separate agent compares that log with `git log` before you read the summary.
- **It improves from its own journal.** Every refusal, block and crash is written down. `/jig:correct` reads the repeats, your corrections in past sessions and the review threads, and turns each repeated mistake into a type, lint or test proven on the real mistake; nothing changes until you approve it. A schedule may start it (`/loop 7d /jig:correct`): then it only proposes.
- **Changes to it get measured.** Evals run the same tasks with and without the plugin, and a change to a rule goes through the [`eval`](skills/jig/flows/eval.md) flow before it stays.
- **Cheap models where they're enough.** Each subagent role has a tier: fast models prune comments and post threads, stronger ones judge findings and designs.
- **Light.** One CLI on Node 20+, no runtime dependencies. In your project it only creates `.jig/`.

## Who it's for

The core doesn't care which agent, language or framework you use: it deals in events, files and checks. In practice it was built for, and is best at, **Claude Code, TypeScript and frontend** apps (web, Electron, Tauri, monorepos included). Four things matter most:

- **Deterministic checks.** If code can decide something, code decides it: the gates, the review plan, whether a merge request may go, which merge requests need review. Same input, same answer. The model only gets the questions no tool can answer.
- **Architecture.** [stratum](https://github.com/PetukhovArt/stratum) checks module layers and boundaries on every edit, and the `module-design` flow sketches two designs before writing either.
- **Verification.** Types and lint every turn, the UI checked against its reference and proven in the running app, review findings confirmed by a second model.
- **Extensibility.** Other languages plug in through your own `checks`, other agents through an adapter, your team's review process through a [process adapter](docs/review-cycle.md#process-adapter).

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

<details><summary><b>All 18 flows</b></summary>

| flow | for |
| --- | --- |
| [afk-mode](skills/jig/flows/afk-mode.md) | work unattended toward a checkable done condition, or turn a queue of tasks into a stack of merge requests the human lands. |
| [break-it](skills/jig/flows/break-it.md) | attack a feature in the running app and report reproduced bugs (bug bash), one breaker subagent per screen or claim. |
| [bug-fix](skills/jig/flows/bug-fix.md) | reproduce, find the root cause, fix, prove. |
| [custom-flow](skills/jig/flows/custom-flow.md) | no flow fits, or the work is large and cross-cutting: frame it, design its workflow, run each unit as an experiment, leave a decision trail. |
| [deepening](skills/jig/flows/deepening.md) | find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks. |
| [diagnose](skills/jig/flows/diagnose.md) | find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix. |
| [eval](skills/jig/flows/eval.md) | measure how a change to an atom, flow or skill changes agent behavior before you keep it. |
| [feature](skills/jig/flows/feature.md) | build new behavior with the right data shape and prove it on the running product. |
| [investigation](skills/jig/flows/investigation.md) | understand code or a decision without changing it. |
| [metric-climb](skills/jig/flows/metric-climb.md) | improve one metric over many measured attempts until a stop predicate holds; a one-off slowness fix is perf. |
| [module-design](skills/jig/flows/module-design.md) | ground, sketch two shapes in parallel, pick by depth, implement against the sketch. |
| [mr-watching](skills/jig/flows/mr-watching.md) | drive your open merge requests through conflicts, threads and CI, and land a verified stack when the user says so. |
| [perf](skills/jig/flows/perf.md) | measure, explain the limiter, fix, measure again. |
| [prototype](skills/jig/flows/prototype.md) | settle a design decision with a throwaway instrument. |
| [refactoring](skills/jig/flows/refactoring.md) | change structure, keep behavior, prove equivalence. |
| [session-pause](skills/jig/flows/session-pause.md) | stop cleanly with a resume point. |
| [session-resume](skills/jig/flows/session-resume.md) | resume work a previous session left. |
| [ui](skills/jig/flows/ui.md) | build or change the UI part of a task against a reference (a design, an image, an existing implementation, a spec) or the project's own design system, then prove it on every target, width and theme. |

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

<details><summary><b>All 16 skills</b></summary>

| skill | started by | what it does |
| --- | --- | --- |
| [`/correct`](skills/correct/SKILL.md) | you | Find the mistakes agents keep repeating in this repository and make each one impossible: a structure, a type, a lint or a test, proven on a real past mistake; prose last. |
| [`/domain-model`](skills/domain-model/SKILL.md) | you or the model | Naming a type, field or term; an if/else growing on one shape; an ADR-level decision. |
| [`/grill`](skills/grill/SKILL.md) | you | Interview the user about a plan, a decision or an idea, one question at a time, until every branch of its decision tree is settled. |
| [`/jig`](skills/jig/SKILL.md) | you | Run a task through a jig flow: pick the flow, track its steps, prove the result. |
| [`/jig-explain`](skills/jig-explain/SKILL.md) | you | Explain the current topic visually: pseudocode, call trees, file trees, diagrams. |
| [`/jig-init`](skills/jig-init/SKILL.md) | you | Set jig up for this project, or settle it after the project changed: discover tools by the jig catalog, ask the user only what code cannot know, write an explicit .jig/config.jsonc, set up the tools the user chose with their own commands, propose the personal UI driver commands, then run jig doctor. |
| [`/jig-review`](skills/jig-review/SKILL.md) | you or the model | Review a diff with finders and a separate judge. Mode review: someone else's merge request, threads, re-review. Mode pre-mr: your own diff before the merge request. |
| [`/jig-review-cycle`](skills/jig-review-cycle/SKILL.md) | you or the model | Review every merge request awaiting your review in one pass, post the threads, record the verdict. |
| [`/jig-slots`](skills/jig-slots/SKILL.md) | you or the model | Give a task its own git worktree, or show a finished branch in a slot with a warm dev server. |
| [`/jig-task-status`](skills/jig-task-status/SKILL.md) | you | Keep a reviewable decision trail of a long or unattended run: one TSV row per decision, step or question, and an HTML page built from it on demand. |
| [`/jig-video`](skills/jig-video/SKILL.md) | you or the model | Record a narrated demo video of a change by driving the app. Only when the user asks for a video, demo or screencast. |
| [`/jig-visual-mr`](skills/jig-visual-mr/SKILL.md) | you or the model | Write and publish the current branch's merge request description from the jig template (goal, reviewer notes, diagrams, evidence). |
| [`/to-gherkin`](skills/to-gherkin/SKILL.md) | you or the model | Writing acceptance: Gherkin scenarios or an HP/ALT/EXC list. |
| [`/to-spec`](skills/to-spec/SKILL.md) | you | Turn the current conversation and the code into a spec (a PRD), without interviewing the user. |
| [`/to-tickets`](skills/to-tickets/SKILL.md) | you | Split a decided plan or spec into tickets on the project's tracker, one vertical slice each, in dependency order. |
| [`/worker`](skills/worker/SKILL.md) | you or the model | Ground rules and report format of every jig agent; loaded by the jig agents, not the main session. |

</details>

<!-- skills:end -->

## How it's built

**Basics first.** Think of Maslow's pyramid. An agent that can break the build gets nothing out of a clever plan, so the lower layers come first. They also last longest. The upper layers get thinner with each model release, because models learn to do that part themselves, so jig keeps them small ([more](docs/agents.md#the-harness-pyramid)).

```text
       evolution       journal, /jig:correct                 ┐
     orchestration     /jig, flows, review, decision trail   │ thin: models catch up here
        context        atoms read when they apply            ┘
     verification      gates, tsc, ESLint, stratum, UI proof ┐
        safety         no suppressions, rules for comments   │ solid: worth the effort
       execution       worktrees, slots with a running app   ┘
```

**Rules live in hooks.** A rule that a tool can enforce goes in a hook. The model can't skip a hook, argue with it or forget it after compaction ([hooks and gates](docs/hooks.md)).

**UI proof means the real app.** Passing tests don't show that a screen still works. The agent brings the app up and acts as a user would, with whatever app control tool the environment gives it (for example agent-view, a browser DevTools client or computer use). The UI part of a task is compared with its reference, and every target, width and theme of the project's matrix is captured and audited; `jig pre-mr` checks the receipts ([UI proof](docs/ui-proof.md)).

**Architecture gets checked too.** Module layers and boundaries live in a [stratum](https://github.com/PetukhovArt/stratum) config and are checked on every edit, fast enough that nobody notices.

**Review findings need evidence.** Finders look for problems aggressively, each with its own question. Then a judge on a different model keeps only what it can prove on quoted lines, so one model's blind spot can't confirm itself. Severity comes from a closed list: `Important` means the merge waits ([review](docs/review.md)).

**Short rules, read when they apply.** There's no giant system prompt. Each rule is a short file (an atom) with a one-line trigger, and the agent reads it only when the work matches.

## Atoms and roles

Atoms are those short rules, indexed in [`skills/jig/SKILL.md`](skills/jig/SKILL.md) by when in the work they apply. Roles are templates for the subagents that flows start, each with a model tier and effort ([more](docs/flows.md)).

<!-- atoms:start -->

<details><summary><b>All 27 atoms</b></summary>

| atom | group | apply |
| --- | --- | --- |
| [automate-repeats](atoms/automate-repeats.md) | process | to any non-trivial edit, migration, analysis or check: build the tool that does it or proves it (codemod, script, generator) so a reviewer can rerun it |
| [autonomy](atoms/autonomy.md) | process | when you are about to ask the human 'should I do X?' or to stop and wait |
| [context-window](atoms/context-window.md) | process | when context fills up: large outputs, long files, repeated reads, fan-out work |
| [questions](atoms/questions.md) | process | before you ask the human anything, or when you interview them about a plan: look facts up, settle observable forks by experiment, ask only real choices |
| [small-steps](atoms/small-steps.md) | process | to multistep work and to how you stack commits and merge requests |
| [writing-for-agents](atoms/writing-for-agents.md) | process | when you write or edit text an agent runs on: a skill, a flow, an atom, a role, AGENTS.md or CLAUDE.md |
| [design-it-twice](atoms/design-it-twice.md) | design | when facing a novel module interface, data shape or architectural decision with no precedent in the codebase, or when a new requirement lands in an existing design |
| [do-less](atoms/do-less.md) | design | when sizing a change, adding an option or abstraction, or sequencing an addition |
| [module-depth](atoms/module-depth.md) | design | before you write code that crosses a function boundary: a new or changed signature, exported type or module surface |
| [one-way](atoms/one-way.md) | design | when introducing a new API, abstraction or way of doing a task while old ones exist: migrate every caller and delete the old way in the same wave |
| [patterns](atoms/patterns.md) | design | when designing a module interface with two or more variants, or when untangling complex code: a switch on type, an instanceof chain, duplicated conditional creation, an import cycle |
| [shared-state](atoms/shared-state.md) | design | when concurrent actors, modules or runs might write the same file, key, branch or state object, or when a command must survive crashes and retries |
| [system-edges](atoms/system-edges.md) | design | when wiring validation, error handling, adapters or imports across modules |
| [ux](atoms/ux.md) | design | when you build, review or attack UI: components, markup, styles, screens |
| [comments](atoms/comments.md) | code | when you add, keep or review a code comment |
| [dead-code](atoms/dead-code.md) | code | when deleting code believed unused, or reviewing a diff that leaves an export, file or branch nothing reaches |
| [docs](atoms/docs.md) | code | when writing, editing or reviewing a Markdown document (README, docs, ADR, glossary) |
| [effects](atoms/effects.md) | code | when writing or reviewing reactive code (Vue, React, Solid, signals, stores) |
| [tests](atoms/tests.md) | code | when you write, change, keep or review a test |
| [typescript](atoms/typescript.md) | code | when reading or editing TypeScript |
| [change-impact](atoms/change-impact.md) | proof | before you change code other code depends on |
| [evidence](atoms/evidence.md) | proof | to every claim in a reply or report |
| [prove-shippable](atoms/prove-shippable.md) | proof | after completing a task, before declaring done: verify against the real artifact, not a proxy, a self-report or 'it compiles' |
| [root-causes](atoms/root-causes.md) | proof | when debugging |
| [why-this-number](atoms/why-this-number.md) | proof | before you trust, report or act on a measured number: a speedup, a regression, a latency, a throughput, an eval score |
| [reader-cost](atoms/reader-cost.md) | review | when shaping or reviewing code that is hard to trace |
| [smells](atoms/smells.md) | review | when judging whether a hunk is a code smell |

</details>

<!-- atoms:end -->

<!-- roles:start -->

<details><summary><b>All 17 agents</b></summary>

| agent | model / effort | when |
| --- | --- | --- |
| [jig:breaker](agents/breaker.md) | sonnet/high | jig break-it only: attacks a running screen. |
| [jig:composer](agents/composer.md) | sonnet/medium | jig-review only: writes one expanded comment. |
| [jig:deepener](agents/deepener.md) | opus/high | jig-review and deepening only: proposes a deepening. |
| [jig:design-judge](agents/design-judge.md) | opus/high | jig ui flow only: judges a blind before/after design pack. |
| [jig:finder](agents/finder.md) | opus/high | jig-review only: finds candidates in one partition. |
| [jig:fixer](agents/fixer.md) | sonnet/high | jig mr-watching only: triages review threads. |
| [jig:journal-auditor](agents/journal-auditor.md) | sonnet/medium | jig afk-mode only: audits an unattended run. |
| [jig:judge](agents/judge.md) | opus/medium | jig-review only: judges candidates. |
| [jig:module-sketcher](agents/module-sketcher.md) | opus/high | jig module-design only: sketches one interface. |
| [jig:outcome-checker](agents/outcome-checker.md) | opus/medium | jig-review only: rechecks earlier findings. |
| [jig:poster](agents/poster.md) | haiku/low | jig-review-cycle only: posts as told. |
| [jig:referee](agents/referee.md) | opus/high | jig coliseum only: cross-judges candidates. |
| [jig:review-cycle-pass](agents/review-cycle-pass.md) | sonnet/high | jig-review-cycle only: runs one pass. |
| [jig:review-runner](agents/review-runner.md) | opus/medium | jig-review only: runs one review end to end. |
| [jig:test-reviewer](agents/test-reviewer.md) | sonnet/medium | jig-review only: finds wrong or redundant tests. |
| [jig:ui-reviewer](agents/ui-reviewer.md) | opus/high | jig ui flow only: reviews UI against its reference. |
| [jig:verifier](agents/verifier.md) | sonnet/high | jig mr step only: runs the acceptance checks, records a verdict. |

</details>

<!-- roles:end -->

## Agents

Adapters exist for Claude Code (the plugin's hooks), Grok Build (it reads the same plugin hooks) Codex CLI (`jig hooks codex --install`) and OpenCode (`jig hooks opencode --install`). The core doesn't depend on the agent, so a Cursor adapter can be added ([what each agent lets a plugin do](docs/agents.md)).

## Docs

[Hooks and gates](docs/hooks.md) · [Configuration](docs/configuration.md) · [UI proof](docs/ui-proof.md) · [Review](docs/review.md) · [Review cycle](docs/review-cycle.md) · [Flows, atoms and roles](docs/flows.md) · [Commands](docs/commands.md) · [Agents](docs/agents.md) · [Evals and benchmarks](docs/evals.md) · [Issues](docs/issues.md) · [Changelog](CHANGELOG.md)

MIT © Artem Petukhov
