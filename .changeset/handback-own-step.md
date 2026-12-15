---
"jig": patch
---

`mr-watching` makes `jig mr handback` its own step, also when the user's checklist leaves it out, and treats a nonzero exit as a failure to report. The process adapter contract says what `handback !<iid>` means (the tracker refs that request names) and that an adapter with `handback` answers `author-queue` too.
