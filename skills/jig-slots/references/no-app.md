# One worktree, no running app

Tests, a refactoring or an analysis that never start the app need no ports: a plain worktree is enough.

- `git worktree add <dir> <branch>`, or `git worktree add <dir> -b <branch>` for a new one (base it on the branch the user names).
- Or the agent's native mechanism (`isolation: worktree` on a subagent, `claude --worktree <name>`): it lands in `.claude/worktrees/`. Read `native-worktrees.md` before such a worktree starts a dev server.
- A fresh worktree holds only tracked files. When the task needs ignored ones (an env file, a local settings file), run `jig worktree seed <dir>`: it never echoes their contents.
- Work only inside the worktree. When done: `git worktree remove <dir>`; delete the branch only if the user asks.
