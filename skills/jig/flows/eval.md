---
name: eval
description: "measure how a change to an atom, flow or skill changes agent behavior before you keep it."
---
# eval

**You own the experiment design. Frame, blind, run, read every output, then decide.**

Atoms: writing-for-agents, docs, why-this-number, evidence.

Blinding holds for everything a candidate agent sees (directories, file names, the prompt): none of the words eval, test, judge, experiment, rubric, score, compare, benchmark, candidate, arena; no project-shaped names a user would pick; no request to list the skills, atoms or files it applied; no hint that other runs exist.

1. Frame the variant (the diff) and the success behavior; write 3 to 6 rubric criteria for the judge only. Case: one under `<root>/evals/agent/`, or a new one beside them (`case.yaml`, `prompt.md`, `fixture/`, `graders/`, `scaffold.sh`) with an organic user request as its prompt. Base and variant each in their own worktree.
2. Run `node "<root>/evals/run-local.mjs" --plugin <tree> --case <name> --runs <N> --out <dir>` per tree on two or more models (`--model`, in the order `jig tiers` prints); `--arms with,without` when the question is whether the plugin helps at all. Graders run on another model (`--judge-model`) and see outputs by run label, never model or variant.
3. Grade from the traces (`<out>/traces/*.jsonl`): which files each run read and what it produced, never its own claims. Read every output yourself; a disagreement with the graders is a biased model or an ambiguous rubric.
4. Keep the variant only when it beats the base beyond the noise (run count and spread, atom why-this-number) with no regression on another case.

Reply: the variant, the rubric, runs per tree and model, scores with spread, per-run notes, where you disagreed with the graders, keep or drop with the reason, the results path.
