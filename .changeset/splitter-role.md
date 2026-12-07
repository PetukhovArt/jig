---
"jig": minor
---

Agent `jig:splitter` splits a task that triage sent to `split` into tickets with skill `to-tickets` in a role mode: vertical slices in dependency order with acceptance, blockers and a mark for the factory or a person, reported as JSON for the runner to create; `to-tickets` is now model-invocable (#68)
