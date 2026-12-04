---
"jig": minor
---

Flow `ui` gets a second judge: `jig ui council pack | score | run | summarize`, a blind before/after design review. Each scene and pose is shown as A and B with the new version on a random side; reviewers (two fresh `jig:design-judge` agents by default, other vendors through `ui.council.reviewers` commands) answer per axis, including `consistency` with the neighbor screens. An axis where the old version wins, or a `broken` fix on the new one, fails the step. The `ui-council` receipt is required by `jig pre-mr` with no reference and once a council pack exists on the branch.
