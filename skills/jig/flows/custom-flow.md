---
name: custom-flow
description: "no flow fits, or the work is large and cross-cutting: frame it, design its workflow, run each unit as an experiment, leave a decision trail."
---
# custom-flow

**You own the workflow. Design it before any code, run it as experiments, leave a trail a human can audit after stepping away.**

Atoms: prove-shippable, small-steps, design-it-twice, shared-state, do-less, lessons-to-checks.

1. Ground (`flows/investigation.md`, how step), then frame: done as a predicate that can pass or fail, the scale in numbers, the blockers, the rigor (biased high for a one-way door or a wide blast radius). A run of hours: show the frame and wait for the go (hitl; afk continues and reports it).
2. Design the workflow before code: atomic units that each land alone, riskiest unknown first; the verification harness built first with its baseline captured, so every check reads old value, new value; a one-way-door design through `flows/module-design.md`; fan out only across seams, each worker in its own worktree. Write the phase list down and add its units to the todo list.
3. Run each unit as an experiment: hypothesis, smallest change, measurement against the predicate on the real artifact, keep or revert. Verdict VERIFIED, NOT VERIFIED or INCONCLUSIVE (not a pass); negatives are reported. Review every delegate's diff; a worker that games a gate is reset with a harder brief, a wrong gate is fixed in its own change. Log one row per decision with `jig task-status log` (fields: `<root>/skills/jig-task-status/SKILL.md`).
4. Verify the whole against step 1's predicate on the real product, not only the harness. A correction you made twice becomes a check (atom lessons-to-checks).
5. Code changed: `flows/mr.md`; else `skip: no code changed`.

Run `jig task-status open` in the session language before the reply.

Reply: the workflow, the rigor and why, the trail, what is verified against the predicate, what is open.
