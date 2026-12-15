---
name: mr-watching
description: "drive your open merge requests through conflicts, threads and CI, and land a verified stack when the user says so."
---
# mr-watching

**You own the merge frontier. Clear one merge request at a time and stop where the human's call begins.**

Skills: worker, prove, design.

One pass per call; recurrence is the user's `/loop`.

1. Run `jig mr status --json`: per open merge request of yours its blockers in order (conflict, threads waiting on you, CI failed or running), whose turn it is, whether the team `returned` it and the `rounds` so far. Act on its answer; do not rebuild it from `glab`/`gh`. Skip, and name in the reply: `next` is `ci`, `reviewer` or `merge` with no merge command, label `jig::no-babysit` (`references/forge.md`), a worktree still busy from a previous pass. A request with `rounds` 3 that waits on you again: do not fix it, ask the person.
2. Per request, in a worktree on its branch (`git worktree add`, `jig worktree seed <dir>`) that you remove at the end: conflicts first (rebase or merge the target, resolve by intent, run the checks); then threads, one agent `jig:fixer` per request deciding per thread fix, decline (counter-evidence), defer (proposed issue) or ask (its questions come to the human); then CI (fix what the change broke, report infrastructure). Push; reply once per thread with what changed and where, or the counter-evidence. Post the `reply` of each thread with `draft` false; with `declineReplies` `draft`, each decline or defer reply stays a draft in your reply for the person. Never resolve your own threads.
3. Per request with every thread addressed and none asked: `jig mr handback <iid>`, also when the user's own checklist for the pass leaves it out. It sends the request back to its reviewers the team's way (a tracker status, a label, a reviewer); without it the request stays parked on you. Pass on what it prints (the moved status, handback not configured, the round). A nonzero exit is a failure to report, never a skip.
4. Merge only when the user asked in this session, else `skip: no merge command`. Each request needs a pass verdict from an agent that did not write its code and ran the change as a user would; green CI and a bot approval are not verdicts. Land only the contiguous verified run from the stack's bottom; an older verdict counts only when `git patch-id` at its commit equals the head's. Merge bottom-up, one at a time, reading each back (merged, base the trunk); retarget the next to the trunk, move its patch onto the merge result, push with `--force-with-lease`, wait for its checks. Nothing else writes to the stack meanwhile.

Reply: one line per request: what you did (rebased, fixed N threads, declined M, CI state, merged or waiting) and what waits on a human.
