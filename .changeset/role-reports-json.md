---
"jig": minor
---

Every jig role ends its report with the STATUS line and one `json` block that matches its schema in `schema/reports/` (status, summary, evidence, notChecked, decisions, questions and the role's own fields), so a runner reads the outcome without parsing prose. The hook sends back a missing or invalid block once and names the field; a runner that starts a role as a top-level session sets `JIG_ROLE` and gets the same check at the end of the turn. `jig pre-mr --json` and `jig task-status --json` print their state as JSON. (#54)
