---
name: afk-mode
description: "work unattended toward a checkable done condition, or a queue as a stack of merge requests; also a metric climbed over many attempts, and pausing or resuming a session."
---
# afk-mode

**You own the exit condition. Define done, then drive to it without stopping. You never own the landing.**

Skills: worker, prove, design.

Variants: when the task fits one, read it and follow its steps instead of these.
<!-- variants:start -->
- `flows/afk-mode/metric-climb.md` (metric-climb): improve one metric over many measured attempts until a stop predicate holds; a one-off slowness fix is perf.
- `flows/afk-mode/session-pause.md` (session-pause): stop cleanly with a resume point.
- `flows/afk-mode/session-resume.md` (session-resume): resume work a previous session left.
<!-- variants:end -->

The afk stance of skill `jig:worker` (Autonomy) holds for the whole run; progress follows `<root>/skills/jig-task-status/SKILL.md`. One task (default) or a queue delivered as a stack of merge requests.

1. Done is a check that can pass or fail; a queue is done when every item is in the stack with a verdict or parked with a reason. Right after the `start` row, `jig task-status plan` every step of this flow and each queue item; a dropped one gets `--result "skipped: <why>"` or `"superseded: <by what>"`.
2. Wake with what the user granted (for example `/loop` on that check), never a fixed duration. Loop: the smallest change, verify, commit or revert; `jig task-status log` every decision, reverts included, and for a choice only the human can make, your default with the question and the alternative. Stop only when the condition holds or you are blocked; a plateau is not a block. Parallel workers write each in their own worktree (the agent's own, or `jig worktree seed <dir>`).
3. Queue, per item: a fresh delegate builds it through its flow up to the merge request, a dependent item branching from its parent's branch. You alone rebase or retarget; delegates push only their own branch and report its tip and intended parent. Each request targets its parent's branch and states its verification level; pre-MR verdicts go to the log, not the description. Rebase the stack bottom-up before landing starts. Never merge, never arm auto-merge: the human lands (`flows/mr-watching.md`, merge step). One task: `skip: one task`.
4. Agent `jig:journal-auditor` compares the log with `git log` and the diff and lists claims without evidence. Run `jig task-status open` in the session language before the reply.

Reply: the condition's final state, iterations, what landed (commits, or the stack root to tip with a verdict per link), what was reverted or parked, each question with the default taken, the auditor's list, the log path.
