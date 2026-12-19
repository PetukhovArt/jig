---
name: mr
description: "the shared last step of every code-changing flow: review your own diff, prove the UI, pass jig pre-mr, open a merge request that proves the change."
---
# mr

**You own what the reviewer sees: a reviewed diff, proven behavior, small ordered commits, nothing left as a draft.**

Skills: worker, prove, code, do-less.

1. Trim your own diff against the base before anyone reviews it (skill `jig:do-less` (Do less)): remove guards and validation for states the types or the caller already rule out, `try`/`catch` around code that cannot throw, casts to `any` that only silence a type error, nesting an early `return` flattens, options every caller sets the same, interfaces with one implementation, code that breaks the style of its file, and every change outside the task. Behavior stays: run the same checks before and after.
2. Review your own diff: skill `jig-review`, mode `pre-mr`. Fix every Act on item; Consider items go to the user in your reply; no second review after the fixes. Then remove stray files, debug output and new comments (skill `jig:code` (Comments)).
3. Merge request wanted: the user asked, or `git remote` prints a name. No: `skip: no merge request asked and no remote` for steps 4, 5 and 7 to 10; run step 6, then stop with the changes uncommitted.
4. On the default branch or a detached HEAD, `git switch -c <type>/<slug>` before the first commit.
5. `jig ui scope` is `ui`: after your last UI edit run the missing `jig ui` commands (`reference`, `reuse`, `mockup`, `prove`; step 7 of `flows/ui.md`). Then `flows/ui/break-it.md` in final-step mode on your diff (hitl: ask with your recommendation; afk: run it), fix what it finds and record `jig pre-mr break-it "<bugs found and fixed, what could not be tested>"`.
6. Spawn agent `jig:verifier`, fresh, with the task, its acceptance items or scenario ids, the worktree, how to run the checks and the diff paths; it records `jig pre-mr verdict`. FAIL: fix what failed and spawn a new verifier. PASS+NOTES: its not-checked items go first in the merge request description.
7. `jig pre-mr [<target branch>]`, with `-- <the task's paths>` when the tree holds uncommitted work that is not the task's. Exit 1 lists what is missing, each with its recording command: run it and rerun. Exit 1 also when the verdict is missing, failed or older than the last edit. No runnable app for the proof: `jig skip-verify --level unit-test|type-check|none --why "<reason>"` with the highest level reached; it waives only the receipts that need the running app. Its `Risk:` line asks for a rating when there is none: do what it says.
   Run the check separately from creation. If it still fails, report the failures and stop before publishing. Only the person can approve an exception through the host's permission prompt or open the request manually.
8. Commits: small, ordered as an argument (reproduction, then fix), Conventional Commits titles.
9. Description by skill `jig-visual-mr`, published with it via `glab`/`gh` (`references/forge.md`), not a draft unless asked. Evidence and Not checked come from `jig pre-mr --json`, in plain words, with Before and After; never a review verdict or a skipped step. No remote: `skip: no remote`, the reply carries the branch and commits.
10. Runtime-visible change: suggest `/jig-video` to the user.

Reply: the merge request link (or branch), the commits, the review counts (Act on fixed, Consider for the user), the verdict and what it left not proven, what the reviewer should look at first. No merge request: the review counts, the verdict and the uncommitted files.
