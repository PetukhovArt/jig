---
name: break-it
description: "attack a feature in the running app and report reproduced bugs (bug bash), one breaker subagent per screen or claim."
---
# break-it

**You own the attack, not the fix. A bug is reported only after it reproduced twice through the UI.**

Atoms: prove-shippable, evidence, autonomy, ux.

Standalone on a merge request, or final-step mode from `flows/mr.md` on your own diff: no posting (step 4), the calling flow fixes the findings.

1. List the platforms you can launch and what the change claims (description, task, diff). No app control: `skip: no app control` for steps 2 to 4; the report says no attack ran.
2. Run the branch where SKILL.md says, the app on its own runtime plus the backend if needed, with your own test data sized to stress the feature. Queue each screen the claims touch with the behavior-catalog use cases that reach it; a claim with no screen is its own entry.
3. Spawn agent `jig:breaker` per entry with the entry, use cases, runtime and port, test data, diff paths, atom `ux` and data sizes x1, x10, x100. One app instance serves one breaker at a time: sequential, or parallel only on separate slots. You never drive the app. Merge their tables, drop duplicates (same cause `file:line`), re-run one use case per important bug yourself.
4. Standalone, when the user asked to post: one thread per bug with severity and title, steps, actual and expected result, platforms, use case.
5. Stop every process you started by its port and confirm it is free; the slot's own dev server stays. A tracked change left in the slot: stop and report.

Reply: a table of bugs (severity, title, platforms, use case, cause `file:line`), the claims you could not break, what you could not test and why.
