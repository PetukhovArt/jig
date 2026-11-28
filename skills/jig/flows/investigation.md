---
name: investigation
description: "understand code or a decision without changing it."
---
# investigation

**You own the answer. Read, route, write.**

Atoms: evidence, questions, context-window.

1. State the question in one line and what would count as an answer.
2. How: one subagent with role `explorer` and a short brief (question, scope, atom paths); more only for clearly separate areas; a one-file question you read yourself.
3. Why: answer from the record yourself. `git log -L`, `git log -S`, `git blame`, then the merge or pull request behind each commit and its threads (`glab`/`gh`), docs and ADRs. Cite authors and dates, mark inferences, say what the record lacks.
4. A question that asks what to do gets a recommendation with a trade-off table; a wrong premise is said with the evidence.

Reply: the answer with `file:line`, your own judgment for "are we sure?", what you could not check.
