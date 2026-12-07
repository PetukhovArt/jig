---
"jig": minor
---

`slots.stand` turns slots into shared stands held by a lease: `jig slot acquire` takes a free one or refuses at once naming the holder and the lease end, `jig slot release` ends the lease, an idle stand stops, and a stand may run on an SSH host with its ports forwarded back (#57)
