---
"jig": minor
---

`/jig-review-cycle !<n>` (or `#<n>`, or a merge request URL as the first argument) runs the full pass for that one merge request: review, post, resolve and verdict; `jig review-cycle queue --mr <ref>` narrows the queue and prints `NOT-WAITING` when the merge request does not wait on you (#56)
