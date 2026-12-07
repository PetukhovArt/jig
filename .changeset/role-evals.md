---
"jig": minor
---

Factory role evals: `evals/roles/` holds labelled cases per target (triage exit, self-grill questions, verifier seeded bugs), `node evals/roles.mjs run <target>` scores a role against them, and `npm run check` fails when a role changed since its baseline, scores below its bar, or a case leaks a tracker key or a private name (#69)
