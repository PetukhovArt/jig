---
"jig": minor
---

New agent `jig:planner` (Opus, high effort, read-only) turns a ticket that triage sent to spec into a plan card: it settles facts and choices it is at least 75% sure of and records them with the reason or the rule, and asks the person only on low confidence, an irreversible choice, a project rule or a UI invariant. The card holds the goal, the done criterion, the decisions, the questions by weight and a Validation list of HP/ALT/EXC scenarios; more than three open choices make it "needs discussion" with one question: a live grill or a split. (#62)
