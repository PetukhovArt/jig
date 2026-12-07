# Project rules

Decision, UI and architecture rules that need judgement live in `.jig/rules/*.md`, one rule per file. A rule a machine can check stays a check ([hooks and gates](hooks.md)); only judgement goes here.

```md
---
id: dialog-buttons
kind: ui
paths: ["src/dialogs/**"]
why: users confirm by habit in the same corner
evidence: [src/dialogs/ConfirmDialog.vue:40-52]
---

The primary action sits on the right, the cancel action on its left.
```

- `id`: the name a role cites in `decisions[].rule` of its report ([agents](agents.md#the-report-a-runner-reads)).
- `kind`: `decision`, `ui` or `architecture`.
- `paths`: globs from the repository root that the rule applies to.
- `why`: the reason, in one line.
- `evidence`: the code the rule rests on, a path with an optional `:line` or `:from-to`. When a path is gone the rule is stale: `jig doctor` warns, and `jig policy` and `jig rules sync` leave it out until the rule cites code that exists.

## Team and personal rules

- A **team** rule is a file in `.jig/rules/` that git tracks or does not ignore: commit it with the code.
- A **personal** rule is a file there that git ignores locally: add its path to `.git/info/exclude`. A worktree made with `jig worktree seed` gets a copy; a worktree without one reads the personal rules of the main checkout.
- A personal rule with the id of a team rule conflicts with it: the team rule applies, and `jig policy` returns the personal one as a question for its owner.

## Commands

- `jig policy <decision|ui|architecture|all> --for <file>... [--json]`: the rules whose `paths` match one of the files, each with its id, kind, source (`team` or `personal`) and file, then the conflicts as questions and the stale rules it left out. A runner puts the output in a role's brief.
- `jig rules sync`: writes the team rules in the forms each host reads: `.claude/rules/jig-<id>.md` with `paths`, `.cursor/rules/jig-<id>.mdc` with `globs`, and a block between `<!-- jig:rules:start -->` and `<!-- jig:rules:end -->` in the root `AGENTS.md`. It removes the files of rules that are gone. Run again with no change, it writes nothing. Personal rules are not synced: they reach roles through `jig policy`.

[Review](review.md) reads the rules whose `paths` match the changed files as standards, next to the instruction files it finds.
