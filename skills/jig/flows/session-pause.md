---
name: session-pause
description: "stop cleanly with a resume point."
---
# session-pause

**You own a clean stop. Leave a checkpoint a cold-start agent can resume from.**

Atoms: autonomy.

Finish or revert the change in flight and stop the subagents you started. Commit work in progress as `wip: <what>` on the current branch. Write `.jig/pause/<branch>.md`: the flow and its step, the todo list with states, the open question, the last decision, the first action on resume; a run with a task-status log also logs a `pause` row (`jig task-status log`).

Reply: where you are in the flow, what is on disk versus only in your head (paths, no diffs), the commits and whether the tree is clean, the note path, the first action on resume. A pause, not a final report.
