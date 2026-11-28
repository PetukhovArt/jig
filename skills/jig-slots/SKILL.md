---
name: jig-slots
description: "Give a task its own git worktree, and show finished branches in a slot: a worktree with a warm dev server on offset ports. Use when work must run in parallel with other agents or app instances, or a flow asks for a worktree or a slot."
---

# jig slots

`${CLAUDE_PLUGIN_ROOT}` is the plugin root when the agent sets it, otherwise the directory two levels above this file.

CLI: `node "${CLAUDE_PLUGIN_ROOT}/bin/jig.mjs" slot <new|show|release|ls|rm>` and `... worktree <seed|deps|sweep|remove>`. Slot settings live in the `slots` section of `.jig/config.jsonc`, seed settings in its `worktree` section; a human edits both.

Terms:
- **worktree**: a separate tree where an agent edits the code of one feature.
- **slot**: a worktree with packages installed and the dev server always running, numbered from 1. A slot shows a branch: `slot show <n> <branch>` checks it out detached (one hot reload) and installs when a lock file changed. New edits reach it by another `show`.

Pick the case and read only its reference:
- One worktree, no running app (tests, refactoring, analysis): `references/no-app.md`.
- Several agents in parallel, no running app: `references/parallel-no-app.md`.
- Slots with running app instances: `references/app-slots.md`.
- A background agent prepares a slot for you: `references/background.md`.
- The agent's own built-in worktrees: `references/native-worktrees.md`.

Rules for every case:
- One writer per worktree. Never run two agents in one checkout.
- `slot show` refuses a slot another session showed to in the last 2 hours, or that a plain `git checkout` moved. Your own session is never refused. `--force` breaks the other session's running work: take another slot, ask the user, or `slot release <n>` when you are done with yours.
- A fresh worktree has only tracked files: `worktree seed <dir>` copies the ignored files and links from the main checkout. `slot new` seeds by itself.
- Work only inside the path `slot new` printed. Check against your own slot's app instance (ports from `slot new`, `slot ls` or `slot show`), never a neighbour's: point your app control tool (`skills/jig/SKILL.md`) at them.
- `slot rm <n>` stops no process: stop yours by their ports first.
- `worktree sweep` sorts worktrees into buckets and deletes nothing. Delete an item only after the user agrees to that item: `worktree sweep --yes <path|slot>`.
