# A background agent prepares a slot

Provisioning a slot with a running app is minutes of tool calls whose output is noise. Delegate it to a **background subagent**; the steps are in `app-slots.md`.

**The processes are not the agent's to hold.** The dev server and the app instance outlive the agent that starts them. A background shell of the agent (Claude Code: the Bash tool's `run_in_background`) is killed when the subagent hands back, and you get a "ready" report for a dead slot.

- **Launch detached**: Linux `setsid <launch> > <scratch>/slot-dev.log 2>&1 &`; macOS has no `setsid`, so `nohup <launch> > <scratch>/slot-dev.log 2>&1 &` (it works on Linux too). On Windows do not type `start` into the agent's shell: write the `.cmd` launcher (`app-slots.md`, Windows launch).
- **Prove liveness by connecting**: the dev port is LISTENing, the control port accepts a connection, and the app control tool attaches. Exit 0 of a launch proves nothing about a server that dies three seconds later.
- **Scratch outside the worktree**: launchers, logs and profiles go in `%TEMP%\jig-slots\<repo>-s<N>\` (POSIX `${TMPDIR:-/tmp}/jig-slots/<repo>-s<N>/`). The log is the only way to diagnose a slot that came up wrong, since a detached process has no console.
- **Name the window** `slot<N> <worktreeDir> [<branch>] localhost:<devPort>` (the re-title recipe is in `app-slots.md`), so a human can tell the windows apart.

The agent returns one record: slot N, dir, branch, dev URL, control port, log path, the multi-instance check result. If liveness fails, it returns the tail of the log instead of retrying blind.

Teardown stays with the task's owner (`app-slots.md`, Teardown): kill the detached processes by port before `jig slot rm <N>`, and never a port you did not provision.
