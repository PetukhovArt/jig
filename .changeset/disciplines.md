---
"jig": minor
---

The 27 atoms are now eight discipline skills the model or an agent loads when their trigger matches: `prove`, `do-less`, `design`, `code`, `tests`, `ux`, `docs` and `domain-model`; `worker` holds how to work a step (scope, questions, autonomy, context, small steps) and the agent report. Flows name them in a `Skills:` line, review angles in a `**Skills:**` header, agents preload theirs through `skills:`. `jig build` rejects a mention of a skill that does not exist. `jig atom` and `jig build --atoms-only` are gone.
