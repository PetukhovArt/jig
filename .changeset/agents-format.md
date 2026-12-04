---
"jig": minor
---

The roles `fixer` and `breaker` are now plugin agents `jig:fixer` and `jig:breaker` (`agents/`), with their model and effort in the file and the shared ground rules in the new `jig:worker` skill. Every jig agent ends with a report that starts `STATUS: done|issues|blocked|question` and has the sections Done, Evidence and Not checked; a `SubagentStop` hook sends a report without them back once. `fixer` triages each thread into fix, decline (with proof), defer or ask, and never declines a security, permission or data thread on judgment alone.
