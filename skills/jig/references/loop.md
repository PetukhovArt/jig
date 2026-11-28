# Weekly improvement loop

Turns a week of journal signals into proposals; you apply nothing without the human's approval.

Run `node "<root>/bin/jig.mjs" loop` (`--days <n>` for a window other than 7): it aggregates `.jig/journal/*.jsonl` and prints the path of `.jig/runs/_loop/<YYYY-MM-DD>/candidates.md`; no candidates: say so and stop. Read it yourself and keep a candidate only when it holds in six months, changes a future decision and is not already written. Put each fix at the highest level that works (structure, type, check, atom, flow step, a tool issue): a mechanism beats text, and a rule the evidence shows is wrong is a proposal to remove it. Wait for the decision on each item; every accepted proposal cites its candidate.

Reply: **Accepted** (problem, proposal, where), **Rejected** (proposal, failed filter), **Backlog** (pattern, where seen, proposed enforceable mechanism with no home yet), the candidates file path.
