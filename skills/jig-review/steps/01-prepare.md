# Prepare

## Project config

`.jig/review.jsonc` exists (the one the branch tracks, otherwise the main checkout's, the first entry of `git worktree list`; `jig review-plan` names it on its `config:` line): read [`../references/project-config.md`](../references/project-config.md) first; it decides what to search next and which ceilings apply. No file: the defaults apply and you need not read that reference (`jig review-plan` prints `config: default`).

## Target

- Mode `review`, a merge request URL or number: review its source branch; fetch and check it out when needed.
- Mode `review`, no argument: the current branch.
- Mode `pre-mr`: the current branch with its uncommitted changes.

Mode `review` with a merge request URL or number, or when asked to post: resolve the merge request ("Merge request of the current branch" in `forge.md`); it keys the state. A branch with no merge request named: no forge call, no state.

## Base and diff

`@{upstream}` is the same branch on the remote, not the base: on a fully pushed branch that range is empty.

**Choose the base in this order:**
1. A merge request is known → `origin/<its target branch>` ("Read a merge request" in `forge.md`). The target is not always the default branch (an epic branch, `develop`, a stacked merge request): never substitute `main`.
2. Mode `pre-mr`: the branch the merge request will target. The user or the flow named it → that; otherwise as in 3.
3. No merge request → `jig review-plan` without a base tries `@{upstream}`, then `origin/HEAD`, and prints which one it took. Name a guessed base in the report: without a merge request it is a guess, and in GitFlow the real base is usually `develop`.

The reviewed diff is `git diff $(git merge-base <base> HEAD)`: the commits of the branch plus uncommitted changes. New untracked files are not in it: `jig review-plan` counts them; in mode `pre-mr` run `git add -N <files>` so they are reviewed.

**Scope in mode `pre-mr`.** The working tree is part of the diff, so uncommitted work that is not the task's (another agent, a parallel task, the user's edits) would be counted and reviewed. `git status` shows changes outside the task's files → pass the task's paths after `--` to `jig review-plan` (relative to the current directory, as in git). It counts, shapes and prints the diff for those paths only, and fails when nothing under them changed.

**Three dots, never two.** `<base>..HEAD` pulls in everything merged into the branch from the base: on a branch with a merge that is dozens of foreign files every finder reads and nobody can post on. A range computed with two dots anywhere in the run is intersected with `git diff --name-only <base>...HEAD`, and what was cut is named in the summary ([re-review](09-rereview.md) avoids two-dot ranges altogether: its scope comes from per-file patches against the base).

## Selector

The first word after the mode, target and flags, if it is a preset or every token is in the [selector](../references/selector.md) vocabulary. Parse it before anything else: it decides whether the spec is searched (only when angle 15 runs). Indexes with severity and skip rules are searched always ([step 02](02-rules.md)).

## Focus note

Any text after the target, selector and flags is a free note **for this run**: task context, a risk area, "check X". It goes into every finder brief as an extra lens: relate the diff to the note; whatever the note requires and the code does not deliver is a candidate, usually `correctness`.

- The focus directs attention; it does not change severity.
- It does not override the skill's rules or the project's review document, and it does not enable what they forbid.
- Keep it short: its length multiplies by the number of agents.

## Facts and decisions

A block of the shared prefix for finders and judges ([finders](04-finders.md)): what is already established, so no agent raises it again. Four finders raising "empty PUT body" after the caller had already seen the server answer `"OK"`, and a decision recorded in `AGENTS.md` reaching the judge as a bug, are the failures this block prevents.

- **Facts:** what the calling session checked itself (a server response, the code of an external system), each with its source. A review with no calling session: empty. In mode `pre-mr` the session wrote the code: list what it ran and saw.
- **Owner decisions:** sentences from the found `AGENTS.md` and decision documents ([step 02](02-rules.md)) and from the merge request description where a behavior is called intentional. Each with `path:line` or "merge request description".

Claims only, no retelling of documents, up to ~30 lines. In the summary: `facts: N · decisions: M`.

## Spec

The source of the diff's goal for [angle 15](../angles/15.spec.md). **The spec of a task is what was asked of it**: the task's own text in its tracker (the issue or ticket, its subtasks and comments), or a spec or PRD document that the task or the merge request links. Nothing else is a spec: a project document that describes the area the diff touches (`docs/<area>/spec.md`, a README, a widget's as-is description) is context for the rules finder, never the spec, however it is named. Angle 15 and a review cycle's spec hold are judged against the task's spec only. This is the one definition: a process adapter's `spec` op and `jig review-cycle spec` answer by it too.

Angle 15 not selected: no search. `discover.spec: false` turns it off. Otherwise, the first found wins:

1. a `Spec: <path>` line in the focus note (a review cycle passes the adapter's answer this way) → that file;
2. the tasks the merge request names: issue references and tracker keys (`#123`, `Closes #45`, `PROJ-46`) in its title and description, its source branch name and the commit messages of the range → each named task read in its tracker with its subtasks and comments (the comments matter for [`spec_quote`](../angles/15.spec.md#spec_quote)). A named task is always read, through whatever reaches its tracker (the forge CLI for forge issues, a tracker CLI or tool the session has); no way in → `spec: not found (<key>: no access)`, never a fallback to another source;
3. a spec or PRD document that the task from item 2 or the merge request description links.

The merge request description is only a source of references: the author of the diff writes it, and a mismatch between it and the code is documentation drift, not a spec finding. Nothing found: angle 15 does not run, the summary says `spec: not found`. Do not ask the user: a spec is not a precondition of a review. The spec file goes by path to every finder that carries angle 15.

**Keep the text you judged by.** A spec that is not already a file (a task read from its tracker, a linked page) is written once to a file, all of its texts together: with state on `<state file without .json>.spec.md` next to the state file, otherwise a temporary file. The output names the source and that file ([output](08-output.md#output), the `spec` tail), so a caller checks spec quotes against the same text the finder read.

## Layout

**A re-review plans on its new range, not here.** Mode `review` with a merge request whose state file exists (`jig review-cycle state-path <number>` prints a path that exists): skip the command below, read [02-rules](02-rules.md), [03-state](03-state.md) and [09-rereview](09-rereview.md); 09 runs `jig review-plan <base> --rereview --state <state path> --mr` on the new range, and its list is the steps for the rest of the run. A full-diff plan of a re-review lists finder and verify steps the run never takes.

```bash
node "<root>/bin/jig.mjs" review-plan <base> [--agent <id>] [--selector <selector>] [--layout <layout>] [--spec] [--ui no] [--mode pre-mr] [--mr] [--no-state] [-- <path>...]
```

Use the active host ID via `--agent` when detection disagrees with the host, including nested sessions. Keep that ID on every plan and tier lookup. `--spec` when a spec was found. `--ui no` when you read the diff and nothing in it renders, styles or lays out what a user sees; the branch's `jig ui scope` receipt wins over it, and without either the UX angle runs. `--mode pre-mr` in mode `pre-mr`. `--mr` in mode `review` when a merge request is known: it turns state, comment texts, re-review and posting on. `--no-state` passes the flag of the same name. No selector argument: pass none; the command picks the default. It prints, and with `--json` returns as data:

- `LINES`: added + removed lines by `git diff --numstat -M` against the merge base, without tests, fixtures, `*.md` and lock files (`package-lock.json`, `Cargo.lock` and the rest jig knows). A rename without edits counts 0. Documents are read only against the spec (angle 15) and add no readers; tests are read only by angle 16; lock files are read by nobody: the diff index lists them as not written. With paths, the `lines:` line names the scope.
- `diff:` the command that prints the reviewed diff, paths included. Every brief and your own reading use this command, never a hand-written `git diff`.
- `N = ceil(LINES / 150)`, at most 5: the number of partitions of the diff's files, at least 1 when there is code; a `behavior` finder each, plus a `conventions` finder when the project adds angles of that kind ([partitions](04-finders.md#partitions-and-kinds)). With `partitions` in the [project config](../references/project-config.md), no `N`: see [partition policy](#partition-policy).
- the layout (`--layout`, else `JIG_REVIEW_LAYOUT`, else `layout` in the [project config](../references/project-config.md), else `auto`). `auto` is `lean`: fresh finders per partition, and you judge ([verify](05-verify.md#layout-lean)); `solo`: the same finders judge themselves. One path for every size.
- the diff shape (tests, new source files, spec), the selector expanded (`auto` too), the mode and whether state is on, the cost estimate (`cost estimate:`), the partitions, the `run:` id, every finder with its partition, kind, angles, tier, effort and model, its diff parts (`diff:`), a conventions finder's documents (`rules:`), the absolute paths of each kind's angle files (`read:`) and skills (`skills:`), the judge model per finder model, the subagent cap, and the angles skipped with the reason;
- last, **the steps for this run**: the files to read from here on, in order. Only those apply.

The printed layout is the plan; do not recompute it by hand. No caps on the number of findings: whatever survives the gates reaches the author.

### Partition policy

The project config sets `partitions`, a text: the output says `partitions: by the project policy` and prints `partition policy:` (the text), the changed code files with their counted lines and the imports between them, and no finders, diff parts or steps. The session that asked for the review delegates as for any plan with `runner:`; the review runner does the grouping:

1. Group the code files by the policy text, and only by it: the file table and the imports are the material. Every code file goes into exactly one group, at most `maxParallel` groups; tests and documents follow their code by themselves.
2. Run the same command again, the same arguments, plus one `--partition <name>=<path>,<path>` per group. A name is lowercase letters, digits and dashes (`editor`, `domain-journal`); a path is from the repository root, as printed; a path ending in `/` takes every changed file under it. A file in no group or in two fails the command with the files named: fix the grouping and run again.
3. That output is the plan: partitions named after the groups, the finders, the diff parts (`<name>-code-*`), the steps for this run. It repeats `partition policy:`; every finder gets the text in its brief ([finders](04-finders.md#spawn), item 7). Say the grouping in one line of the summary.
