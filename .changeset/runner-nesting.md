---
"jig": patch
---

A review runner that has no `Agent` tool (the host's nesting limit) returns `needs fan-out: no Agent tool` instead of carrying every finder's angles alone, and `jig-review-cycle` spawns it again from its own layer.
