---
"jig": minor
---

`slots.ready` names a command that exits 0 once the app in a slot reaches its working screen; `jig slot ready <N> [--timeout <s>]` runs it with the slot's ports until it passes, so an agent never drives an app that is still loading.
