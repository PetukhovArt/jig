---
"jig": minor
---

An agent's edit of `.jig/config.jsonc` or `.jig/config.local.jsonc` that turns a check `false` or `"off"`, or removes a section, now asks the user first; agents without an ask, and runs with permission prompts off, are denied.
