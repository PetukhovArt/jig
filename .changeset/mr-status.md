---
"jig": minor
---

`jig mr status [--json]` lists your open merge requests through `glab` or `gh` with their blockers in order (conflict, threads waiting on you, CI failed, CI running) and whose turn it is. The mr-watching flow starts each pass from it instead of collecting the state by hand.
