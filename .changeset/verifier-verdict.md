---
"jig": minor
---

`jig pre-mr` now needs an independent verdict on every branch: agent `jig:verifier`, which did not write the change and edits no code, checks each acceptance item or scenario id by running it and records `jig pre-mr verdict PASS|PASS+NOTES|FAIL "<evidence>"`. A verdict older than the last edit of the branch's files, or a FAIL, fails `pre-mr`. A branch with a `skip-verify` reads at most PASS+NOTES and lists each waived level as `Not proven:`. The unproven `Verification level: full` line is gone. The mr step spawns the verifier before `pre-mr`, also when no merge request is opened.
