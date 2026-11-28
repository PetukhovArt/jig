---
name: small-steps
description: "Apply to multistep work and to how you stack commits and merge requests."
metadata:
  group: Process
---
# Small steps

- Each unit ends in a state you can check: a test goes green, a replay passes, a command prints the expected value. Check it as a before/after bracket: show the state before, make the change, show the state after.
- Order commits as an argument: the failing reproduction, then the fix; the deletion, then the reshape.
- A large change is a series of small merge requests, each reviewable on its own. Big diffs lower the quality of both human and model review.
