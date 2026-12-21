---
name: custom-flow
description: "an epic, large cross-cutting work, or no flow fits: frame it, design its workflow, delegate each unit as an experiment, leave a decision trail."
---
# custom-flow

**You own the workflow and write no code: delegates do. Design it before any code, run it as experiments, leave a trail a human can audit after stepping away.**

Skills: prove, worker, design, do-less.

1. Ground (`flows/investigation.md`, how step) in the spec, the code and the observed behavior of the systems it depends on; log each contradiction between them with the decision taken. Then frame: done as a predicate that can pass or fail, checked against a source the delegates do not write (the spec, a dependent system, a captured baseline), the scale in numbers, the blockers, the rigor (biased high for a one-way door or a wide blast radius). A run of hours: show the frame and wait for the go (hitl; afk continues and reports it).
2. Design the workflow before code: atomic units that each land alone, riskiest unknown first; the verification harness built first with its baseline captured, so every check reads old value, new value; a one-way-door design through `flows/feature/module-design.md`, with the reason the other shape lost; fan out only across seams, each worker in its own worktree. Each brief names the files its delegate owns; no file has two owners. Write the phase list down and add its units to the todo list.
3. Run each unit as an experiment: hypothesis, smallest change, measurement against the predicate on the real artifact, keep or revert. Verdict VERIFIED, NOT VERIFIED or INCONCLUSIVE (not a pass); negatives are reported. Review every delegate's diff; a fix round goes to a fresh delegate, a worker that games a gate is reset with a harder brief, a wrong gate is fixed in its own change. A departure from the agreed design is logged before it lands. Log one row per decision with `jig task-status log` (fields: `<root>/skills/jig-task-status/SKILL.md`).
4. Verify the whole against step 1's predicate on the real product, not only the harness. A correction you made twice becomes a check (skill `correct`).
5. Code changed: `flows/mr.md`; else `skip: no code changed`.

Deliver the acceptance page following the jig skill.

Reply: the workflow, the rigor and why, the trail, what is verified against the predicate, what is not met, each split into an implementation defect or a platform limit, what is open.
