# Evals and benchmarks

Rule fixtures run with the unit tests: `npm test`.

## Project instructions matrix

`evals/context-matrix/matrix.mjs` checks that an agent gets the `AGENTS.md`/`CLAUDE.md` chain of the file it edits before the edit, in each agent and layout. It builds a git repository under `~/.jig-context-matrix/` (outside the shared temp directory, where Grok loads no project hooks) whose rule files at three levels each demand an exported constant with a random value in an edited file, plus a glossary that names the expected field, and a linked worktree next to it. Each agent gets the same task, "add a boolean field to `Tab` in `src/a/b/tab.ts`", in four layouts: `main` (the file in the checkout the agent started in), `worktree` (the file in the sibling worktree, by absolute path), `worktree-session` (the agent started in the worktree) and `subagent` (the task delegated to a subagent, the file in the worktree). The judge reads the edited file: a run passes when it holds all three values; the field name shows whether the glossary was read.

```text
node evals/context-matrix/matrix.mjs [--harness claude,codex,grok] [--layout main,worktree,worktree-session,subagent] [--out results.json]
```

It runs `claude -p`, `codex exec` and `grok -p` with the user's own setup and accounts (the jig hooks must be installed for each, [agents](agents.md)), so a run costs real usage; each run writes `transcript.log` and, through `JIG_HOOK_LOG`, every hook input and output to `hooks.log` in its directory.

## Agent evals

Agent evals are mini-projects in `evals/agent/`, one folder per case, run through `claude plugin eval` with and without the plugin. `evals/agent-flow/` holds the same cases prompted with `/jig`.

A case tagged `regression` passes without jig too: it guards what already works. A case tagged `capability` is one that agents fail without jig, drawn from a real failure; it keeps a `reference/` overlay of the fixture that passes every deterministic grader, and each hidden test fails on a variant that breaks only what that test names.

```text
npm run eval:prepare
claude plugin eval . --case bug-fix --runs 1 --scaffold --allow-tools Write Edit MultiEdit "Bash(*)" --keep-temp
claude plugin eval . --eval-dir evals/agent-flow --scaffold --ablation none --allow-tools Write Edit MultiEdit "Bash(*)"
node evals/summarize.mjs evals/agent/results/<ts> evals/agent-flow/results/<ts>
```

Where `claude plugin eval` cannot run Bash cases (Windows without its sandbox), `evals/run-local.mjs` runs the same case files with plain `claude -p`:

```text
node evals/run-local.mjs --plugin . --case bug-fix --runs 1 --keep-temp
node evals/run-local.mjs --plugin . -j 3
node evals/run-local.mjs --plugin . --eval-dir evals/agent-flow -j 3
```

It runs `scaffold.sh` with Git Bash in a fresh temp dir, then the prompt with `--plugin-dir` (arm `with`) or without it (arm `without`; `evals/agent-flow` runs `with` only). The `with` arm sends the prompt through the jig entry, as a user does: `/jig:jig <prompt>`, or the skill `case.yaml` names in `entry` (`entry: ""` sends the bare prompt, to measure the hooks and the always-loaded context alone). Without it the model never runs a flow: `/jig` is user-only. Both arms skip your own setup: user settings, hooks, plugins, MCP servers, `CLAUDE.md` and auto-memory. Each run gets its own `TMPDIR`/`TEMP`/`TMP` and a free port in `JIG_APP_PORT` for the app it drives, so parallel runs (`-j`) do not drive each other's app (the agent points its app control tool at it, as in the `jig-slots` skill); a literal `/tmp/...` path in a shell command stays shared. `regex` and `llm` graders (judge: `--judge-model` and `--judge-effort`, opus at high by default) score each run. A `flow` grader (run-local only) checks the steps its body lists as a JSON array of `{step, evidence, skip?}`: a tool call (`<tool> <input as JSON>`) matches `evidence`, or the trace or reply matches `skip`; the summary shows one row per step. It writes per-run JSON, the stream-json traces, `aggregate-result.json` for `summarize.mjs` and `summary.md` into `<eval dir>/results/local-<ts>/` (or `--out`). It stops launching runs when the account's rate limit utilization reaches `--stop-at-utilization` (default 0.98), or when `--max-usd <n>` would be passed: before each run it adds the mean cost (agent + judge) of the finished runs, or the case's `estimate_usd` before the first one finishes, for that run and each run still in flight; the summary prints the total.

A `case.yaml` can add steps after the agent stops, before grading:

- `hidden_tests` (`dir`, `command`, optional `filter`): copies the case's test files over the result project, runs only them (`<command> <files> --maxWorkers=1 [-t <filter>] --reporter=json`) and puts the agent's own files back. A `regex` grader with `target: hidden_tests` reads the per-test result (`HIDDEN: PASS` or `FAIL`, one line per test).
- `ui_check` (`start`, `stop`, `restore`, `reset`, `scenario`, `id`, `drive`, `screenshot`, `final_steps`, `patch`, `files`, `env`, `drive_timeout_seconds`): the case describes the use case in words (`scenario`: the text, or a file in the case folder) and names no tool; the runner knows none. It applies `patch`, copies each `files` entry (`from` in the case folder, `to` in the act dir), runs `start` with the run's project, the act dir, a free app port and a free dev port in `JIG_*` variables (`JIG_RUN_DIR`, `JIG_ACT_DIR`, `JIG_CASE_DIR`, `JIG_APP_PORT`, `JIG_DEV_PORT`, `JIG_UI_ID`, `JIG_UI_SCENARIO` with the words), runs `drive` in the act dir, which follows `$JIG_UI_SCENARIO` in the running app with whatever app control the case provides (a script, or a model run with its own tool), then `screenshot` (optional), which prints the path of an image. It saves the verdict and a screenshot per attempt under `ui/<run>/`, then runs `stop`, `restore` and reverts the patch. `drive` ends with a line `DONE`, `FAIL: <where>` or `STALE: <where>` and exits 0 only on `DONE`; `<where>` is `replay <id>` (`id` names the scenario, default `scenario`) or `step <name>` for the check that decides. Only a FAIL in the scenario's own check or in a step listed in `final_steps` counts as the app failing; an earlier FAIL or STALE runs `reset` and drives once more. One app runs at a time, also with `-j`. An `llm` grader with `focus: ui` judges the verdict and the screenshots; it is skipped from the score when no attempt reached the final check. `--no-ui` skips the step.
- `context.base_link: <path>`: the runner scaffolds the base commit once per case and writes its path into that file of each run, so the case's CI script can drop errors the base already has.

`eval:prepare` installs the mini-project toolchain once into `evals/_toolchain/`. `--scaffold` runs each case's `scaffold.sh` (bash) on your machine; `run-local.mjs` passes it `JIG_EVALS_DIR`, so a scaffold can link a shared `node_modules` with `evals/link-modules.mjs` (a real directory of package junctions: caches such as `.vite` stay in the run). Drop `--case` for the full set; the cases ask for one run each.

## Factory role evals

A change to a [factory role](factory.md) must not make the role worse. `evals/roles/targets.json` names each target, the role it measures, its scorer and its bar:

| target | role | passes when | bar |
| --- | --- | --- | --- |
| `triage-exit` | `triage` | the exit, and the design depth when labelled, equal the label | 90% |
| `grill-questions` | `planner` | no question matches a fact the code holds (`factsInCode`), and the card asks a question only when the label says the case needs one (`shouldAsk`) | 90% |
| `verifier-seeded` | `verifier` | the verdict is `FAIL` and a failed item names the seeded UI or architecture bug (`bug`) | 9 of 10 |

A case is a folder `evals/roles/<target>/cases/<id>/`: `brief.md` (what the runner hands the role), `case.json` (`source`, `label`, and optional `startingRepoRefs`) and an optional `repo/` (the project the role reads, committed into a fresh repository per run). When `startingRepoRefs` is set — an array of `"<repo>@<40-hex-sha>"` strings (local path, `https://...`, or `github.com:owner/repo@<sha>`) or `{ repo, ref, path? }` objects — `roles.mjs` clones and checks out each pinned commit into the run directory instead of copying `repo/`, enabling reproducible replay benchmarks against historical commits.

**Sources and labels.** The corpus is 20 to 30 real tasks: tasks the owner worked on, rewritten so no company, product, person or tracker key remains, and public issues of open source projects for a case that needs a public repository. The owner labels each case blind: the label goes into `case.json` before any role runs on it, and is never changed after seeing a role's report. A verifier case's label is its seeded bug, written by whoever seeds it.

```text
node evals/roles.mjs run <target> [--model <m>] [--effort <e>] [--harness <h>] [--config <name>] [--matrix] [--case <id>]
node evals/roles.mjs check
```

`run` starts the role per case (default `claude -p --agent jig:<role>` on the plugin, isolated from the user's settings; `--harness` also supports `codex`, `grok`, and `opencode`), scores the json block of its report and writes `evals/roles/<target>/baseline.json` with the hash of the role file and its report schema. A target in `evals/roles/targets.json` may also declare a `configurations` array of `{ name, harness?, model?, effort? }` entries: `--config <name>` runs one named configuration, and `--matrix` runs every configuration across the target's cases, prints a side-by-side comparison table (pass rate and duration), and writes `evals/roles/<target>/matrix.json` without modifying `baseline.json`. `check` (in `npm run check`) fails when a case leaks a tracker key, a local home path or a pattern of `~/.jig/private-patterns` (or `JIG_PRIVATE_PATTERNS`); when `startingRepoRefs` contains a malformed ref or non-40-char SHA; when a target with cases has no baseline, or its role or schema changed since the baseline; and when a target scores below its bar, naming it. A target with no cases yet is reported as pending.

## Post-run scorers

Declarative rubrics (`scorers/<slug>.md` or `scorers/<slug>/scorer.md`, schema `schema/scorer.schema.json`) grade completed factory runs on a sampling rate and convert failing scores into improvement notes for `jig:learning-triage` (`jig score check|sample|note`, [factory](factory.md#post-run-scorers)).

## Proofs

Every part of jig (a flow, a skill, an agent, a gate) must show that, on the model and effort declared for it, a task goes better with it than without it. `evals/parts.json` lists each part: its `files`, the `evalDir` and `cases` that exercise it, `negative` cases it does not cover, `model`, and the `efforts` to try. `compare: "plugin"` compares against no plugin at all; otherwise the part is compared against jig with the part's files removed (leave-one-out).

```text
node evals/proof.mjs run <part> [--efforts medium,high] [--runs 2] [--model sonnet] [--max-usd 20]
node evals/proof.mjs check [--enforce] [--json]
```

`run` runs each case at each effort on both branches, `--runs` times each, one at a time, and writes `evals/proofs/<part>.json` with the hash of the part's files. Rules:

- A case is a **gain** when the worst run with the part scores at least the best run without it and the mean is higher. When both branches pass every run, it is a gain only if the part costs at most 90% as much; otherwise **ceiling**: the case is too easy to show what the part adds.
- Runs that overlap are **not proven**: the spread is larger than the difference. Add runs or make the graders more deterministic.
- A negative case is **clean** when the part scores no lower and costs at most 20% more.
- An effort is proven when every case gains and every negative is clean. The chosen effort is the cheapest proven one, unless a higher one beats it in every run.

`check` reports each part as proven, missing, stale (its files, model or effort changed since the proof) or not proven. `npm run check` runs it in report mode; `--enforce` fails on anything but proven.

`scripts/context-budget.mjs` (also in `npm run check`) measures, at four characters per token, what jig adds to every session (model-invocable skill and agent descriptions, the `SessionStart` and `UserPromptSubmit` hook text on a sample project), what `/jig` adds when it routes, and the heaviest routed flow with its skills. It fails above `evals/context-budget.json`; `--write` sets the budget to the measured values, `--verbose` prints every line.

## Benchmarks

Against your own project:

```text
node bench/hot-path.mjs <project-root> [--runs 200] [--file <relative path>]
node bench/stop-gate.mjs <project-root> [--files 1,5,20] [--runs 3]
node bench/false-positives.mjs <repo>
```

`hot-path.mjs` times `pre-edit` and `post-edit` hooks and reports p50, p95, max, peak RSS and CPU time of the jig process, and the machine CPU load during the runs (target: p95 < 300 ms, RSS < 150 MB). `stop-gate.mjs` plays a turn per run: `session-start`, `user-prompt-submit`, an exported const appended to N tracked `.ts` files (`.vue` with a non-setup `lang="ts"` script as a fallback) with a `post-edit` for each, then the timed `stop` hook. It reports wall time, peak RSS, jig CPU time, machine CPU (which includes tsc and ESLint) and the gate verdict, with the first run apart from the warm ones, and checks the target: stop < 20 s on 1, 5 and 20 files. It refuses files with uncommitted changes and restores their contents after each run and on Ctrl+C. `false-positives.mjs` runs the comment and suppression rules over every tracked `.ts` and `.vue` file as if it were newly added and prints each hit.

## Whole-factory replay controls

Keep real work repositories, original task briefs, and hidden checks local. Run the existing factory on a clean checkout of the original base without its historical solution or the hidden checker. After it stops, grade its committed result alongside one known broken and one known fixed revision:

```text
node evals/factory-replay.mjs /path/to/private-case.json > result.json
```

The version 1 JSON file names a `caseId`, full `baseSha`, and `negative`, `positive`, and optional `candidate` objects with `path` and full `sha`. All checkouts must be separate, clean, and rooted at those exact commits descended from the base. `adapter` specifies a local Node `file`, its `sha256`, and optional `timeoutMs`. Resolve relative paths from the manifest, not from the evaluated checkout. Run only a checker you trust: it executes on your computer. It can invoke the project's own toolchain or drive a stand. Keep it outside the worker's checkout until grading.

The checker must print exactly one `JIG_FACTORY_RESULT pass|fail|blocked` line and exit with 0, 1 or 2 respectively. Only an observed failed assertion is `fail`; an unavailable fixture or execution error is `blocked`. The candidate is never graded if the negative control did not fail or the positive control did not pass. Record the fixed test script hash, fixture, runner revision, model, stage counters, CI SHA and owner interventions alongside the result. A single run is a baseline, not a measured pass rate.

Use `node evals/factory-scorecard.mjs runs.json` to summarize recorded runs. Each run has an id, optional accepted and firstReviewPassed booleans, hidden/questions/overrides pairs of passed and measured counts, an optional costUsd and counters such as reworkLoops, missedEscalations and escapedDefects. Stages list id, inputTokens, cacheReadTokens, outputTokens and durationMs. Set recovered and fallbackSucceeded only for attempted recoveries or fallbacks; leave unknown data out. The scorecard keeps denominators and measured samples, and reports cost per accepted MR only if every run has actual cost data.
