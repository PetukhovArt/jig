---
name: investigation
description: "understand code or a decision without changing it; also measure how a change to a skill, flow or agent changes agent behavior."
---
# investigation

**You own the answer. Read, route, write.**

Skills: prove, worker.

Variants: when the task fits one, read it and follow its steps instead of these.
<!-- variants:start -->
- `flows/investigation/eval.md` (eval): measure how a change to a skill, flow or agent changes agent behavior before you keep it.
<!-- variants:end -->

1. State the question in one line and what would count as an answer.
2. How: one read-only exploring subagent (Claude Code: `Explore`) with a short brief (question, scope, the skills to load) that asks for every claim with `file:line`, what was searched and not found, and what stays open; more only for clearly separate areas; a one-file question you read yourself.
3. Why: answer from the record yourself. `git log -L`, `git log -S`, `git blame`, then the merge or pull request behind each commit and its threads (`glab`/`gh`), docs and ADRs. Cite authors and dates, mark inferences, say what the record lacks.
4. A question that asks what to do gets a recommendation with a trade-off table; a wrong premise is said with the evidence.

Reply: the answer with `file:line`, your own judgment for "are we sure?", what you could not check.
