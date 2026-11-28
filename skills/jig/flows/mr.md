---
name: mr
description: "the shared last step of every code-changing flow: review your own diff, prove the UI, pass jig pre-mr, open a merge request that proves the change."
---
# mr

**You own what the reviewer sees: a reviewed diff, proven behavior, small ordered commits, nothing left as a draft.**

Atoms: small-steps, prove-shippable, comments.

1. Review your own diff: skill `jig-review`, mode `pre-mr`. Fix every Act on item; Consider items go to the user in your reply; no second review after the fixes. Then remove stray files, debug output and new comments (atom comments).
2. Merge request wanted: the user asked, or `git remote` prints a name. No: `skip: no merge request asked and no remote` for steps 3 to 8, and stop with the changes uncommitted.
3. On the default branch or a detached HEAD, `git switch -c <type>/<slug>` before the first commit.
4. `jig ui scope` is `ui`: after your last UI edit run the missing `jig ui` commands (`reference`, `reuse`, `mockup`, `prove`; step 7 of `flows/ui.md`). Then `flows/break-it.md` in final-step mode on your diff (hitl: ask with your recommendation; afk: run it), fix what it finds and record `jig pre-mr break-it "<bugs found and fixed, what could not be tested>"`.
5. `jig pre-mr [<target branch>]`, with `-- <the task's paths>` when the tree holds uncommitted work that is not the task's. Exit 1 lists what is missing, each with its recording command: run it and rerun. No runnable app for the proof: `jig skip-verify --level unit-test|type-check|none --why "<reason>"` with the highest level reached; it waives only the receipts that need the running app.
6. Commits: small, ordered as an argument (reproduction, then fix), Conventional Commits titles.
7. Description by skill `jig-visual-mr`, published with it via `glab`/`gh` (`references/forge.md`), not a draft unless asked. Evidence says in plain words how the change was checked, with Before and After; never a `jig pre-mr` line, a review verdict or a skipped step. No remote: `skip: no remote`, the reply carries the branch and commits.
8. Runtime-visible change: suggest `/jig-video` to the user.

Reply: the merge request link (or branch), the commits, the review counts (Act on fixed, Consider for the user), the verification level, what the reviewer should look at first. Steps 3 to 8 skipped: the review counts and the uncommitted files.
