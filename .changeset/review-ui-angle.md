---
"jig": patch
---

`jig review-plan` no longer skips the UX finder in a project without a `ui` section: the finder runs unless the branch's `ui scope` receipt says `none` or the runner passes the new `--ui no` after reading the diff.
