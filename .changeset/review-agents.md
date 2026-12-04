---
"jig": minor
---

Every subagent jig spawns is now a plugin agent in `agents/`: the review roles (`jig:finder`, `jig:test-reviewer`, `jig:judge`, formerly role `verifier`, `jig:composer`, `jig:outcome-checker`, `jig:deepener`, `jig:review-runner`, `jig:poster`, `jig:review-cycle-pass`) and the coliseum roles (`jig:module-sketcher`, `jig:referee`). jig-review still picks each finder's and judge's model per run and passes it at spawn. `skills/jig/references/roles/` is gone; `jig build` rejects a `role` mention. Agent and skill descriptions are shorter, so a session pays less for them.
