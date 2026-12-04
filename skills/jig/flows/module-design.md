---
name: module-design
description: "ground, sketch two shapes in parallel, pick by depth, implement against the sketch."
---
# module-design

**You own the shape. Ground, sketch twice, implement against the sketch.**

Atoms: module-depth, design-it-twice, system-edges, patterns, one-way, reader-cost.

1. Ground: `flows/investigation.md`, how step, over every subsystem the code touches (the caller's grounding counts; extend it), the why step too when ownership or layering moves. `stratum.config.jsonc` layers and rules are constraints; the nearest glossary names new types and fields (skill `jig:domain-model`). `skip: greenfield` only when nothing exists to integrate with.
2. Sketch: `references/coliseum.md` with the design-sketch task, agent `jig:module-sketcher` for candidates and agent `jig:referee` for the cross-judge, at least two structurally different shapes, each screened against `references/module-red-flags.md` and picked by interface depth (`references/deep-modules.md`). State the pick in one line in your reply and go on; wait only when the user asked to see the design first. Pushback, now or later, is grounding evidence: back to step 1, rerun step 2 before more code.
3. Implement against the sketch by replacing `not implemented` bodies; it is the contract. A deviation (a parameter, type or module it lacked) is a decision in the design record saying whether the sketch was wrong, a requirement was missed or the code overreaches; never absorb it silently.
4. Scrap on a pattern, not one instance: the same workaround in unrelated places, escape hatches to compile (`any`, casts, always-set optional fields), callers needing internal rules, two or more deviations of one shape. Subtract first (the new sketch is smaller before it grows), re-ground over what was built, redesign as if the new constraints held from day one, rerun step 2.
5. Fill `references/module-design-record.md` next to the sketch; its summary goes in your reply with the path and into the merge request's Reviewer notes.

Reply: the chosen shape and interface, the losers and why (a table), the referee's verdict and where you disagreed, grafts with sources, deviations and scraps, the record path.
