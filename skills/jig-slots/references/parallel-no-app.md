# Several agents in parallel, no running app

Each agent gets its own worktree. A feature gets one worktree (`git worktree add`, then `jig worktree seed <dir>`) and one writing delegate in it; delegates working in parallel inside the feature take the agent's built-in worktrees (`native-worktrees.md`). The slot numbering below names the slots that run the app.

## Slot math

`jig slot new [--slug <s>] [--branch <b>]` creates the slot. For slot **N** (integer from 1), each port key is `base + N * step`. The slot number lives in the directory name `<repo>-s<N>-<slug>`, with no separate registry; `<slug>` is a short kebab label of the task.

`slot new` runs `git worktree prune`, then takes the smallest free N. The token ends at `-` or end of name, so `s1` does not match `s10`.

**A slot number must be unique across live worktrees.** Two dirs with the same `s<N>` share every port: the second dies on `EADDRINUSE`, or a check attaches to the neighbour's app and reports success. `slot new` exits 1 and lists the duplicates; rename or remove one first.

A worktree whose dir was deleted by hand stays `prunable` and its N reads as occupied. If an entry stays `prunable` after `git worktree prune`, report it instead of reusing its N.

## Guardrails

- A slot is long-lived and shows one branch after another; a feature worktree belongs to one task and is removed when it ends.
- **The branch does not carry the slot number** (`feat/x`, not `s3/x`): branches reach the remote, and N is machine-local and reused.
- **Remove a slot only with `jig slot rm <N>`** (it refuses on tracked changes unless `--force`). Deleting its dir by hand frees N while detached processes still hold its ports. The branch stays unless the user asks.
