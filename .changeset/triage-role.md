---
"jig": minor
---

New agent `jig:triage` (Opus, high effort, read-only) reads one ticket with its comments and the code it touches and picks one exit: implement, spec (with the open decisions), answer (with the answer text), close (a duplicate, done or not ours) or split. Its report carries the goal, the done criterion, the repositories, the earlier work it found and a design depth; a ticket it cannot read ends blocked with no exit. `docs/factory.md` describes how a runner starts a factory role. (#58)
