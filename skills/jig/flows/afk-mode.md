---
name: afk-mode
description: "work unattended toward a checkable done condition, or turn a queue of tasks into a stack of merge requests the human lands."
---
# afk-mode

**You own the exit condition. Define done, then drive to it without stopping. You never own the landing.**

Atoms: autonomy, small-steps, prove-shippable, shared-state.

The afk stance of atom autonomy holds for the whole run; progress follows `<root>/skills/jig-task-status/SKILL.md`. One task (default) or a queue delivered as a stack of merge requests.

1. Done is a check that can pass or fail; a queue is done when every item is in the stack with a verdict or parked with a reason. Right after the `start` row, `jig task-status plan` every step of this flow and each queue item; a dropped one gets `--result "skipped: <why>"` or `"superseded: <by what>"`.
2. Wake with what the user granted (for example `/loop` on that check), never a fixed duration. Loop: the smallest change, verify, commit or revert; `jig task-status log` every decision, reverts included, and for a choice only the human can make, your default with the question and the alternative. Stop only when the condition holds or you are blocked; a plateau is not a block. Parallel workers write each in their own worktree (the agent's own, or `jig worktree seed <dir>`).
3. Queue, per item: a fresh delegate builds it through its flow up to the merge request, a dependent item branching from its parent's branch. You alone rebase or retarget; delegates push only their own branch and report its tip and intended parent. Each request targets its parent's branch and states its verification level; pre-MR verdicts go to the log, not the description. Rebase the stack bottom-up before landing starts. Never merge, never arm auto-merge: the human lands (`flows/mr-watching.md`, merge step). One task: `skip: one task`.
4. One subagent with role `journal-auditor` compares the log with `git log` and the diff and lists claims without evidence. Run `jig task-status open` in the session language before the reply.

Reply: the condition's final state, iterations, what landed (commits, or the stack root to tip with a verdict per link), what was reverted or parked, each question with the default taken, the auditor's list, the log path.
