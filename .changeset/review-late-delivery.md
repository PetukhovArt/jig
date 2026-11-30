---
"jig": patch
---

`jig-review` checks that a subscription callback or a continuation after `await` does nothing when it arrives after teardown, disable or resubscribe ("teardown is reached" no longer refutes it), flags a late-delivery guard one layer has and its sibling lacks, and calls a test wrong when its mock makes async teardown or delivery instant while the test claims that timing.
