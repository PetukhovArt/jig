---
"jig": minor
---

New agent `jig:implementer` (Opus, high effort) builds an approved plan card in its worktree through flow `feature` or `bug-fix` and stops before the merge request. Its report lists the branch, the commits, a risk verdict with the gaps it closed, the Validation results and every decision beyond the plan; a wrong fact in the plan ends the run with a question. A jig hook denies it `git push` and forge or tracker commands, and refuses a brief that holds hidden scenarios (`jig:hidden-scenarios`, `HID-<n>`), for the subagent and for a session started with `JIG_ROLE=implementer`. (#67)
