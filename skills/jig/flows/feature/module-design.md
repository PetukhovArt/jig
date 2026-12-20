---
name: module-design
description: "ground, sketch two shapes in parallel, pick by depth, implement against the sketch."
---
# module-design

**You own the shape. Ground, sketch twice, implement against the sketch.**

Skills: design, do-less, code.

1. Ground: `flows/investigation.md`, how step, over every subsystem the code touches (the caller's grounding counts; extend it), the why step too when ownership or layering moves. The architecture rules are constraints: the architecture tool's layers, and `jig policy architecture --for <files>`; the nearest glossary names new types and fields (skill `jig:domain-model`). `skip: greenfield` only when nothing exists to integrate with.
2. Sketch: `references/coliseum.md` with the design-sketch task, agent `jig:module-sketcher` for candidates and agent `jig:referee` for the cross-judge, two or three structurally different shapes, each screened against `references/module-red-flags.md`. A shape names where each file goes and what it imports; give the sketchers the output of `jig architecture context <planned files>`, or its line that no tool is configured, which your reply repeats. The rubric: depth (`references/deep-modules.md`), locality, seam placement, fit with the architecture rules. State the pick in one line in your reply and go on; wait only when the user asked to see the design first. Pushback, now or later, is grounding evidence: back to step 1, rerun step 2 before more code.
3. Skeleton first: create the chosen shape's files at their places with their imports, types and `not implemented` bodies, and run `jig check edit <file>` on each. A finding of an architecture rule (a layer, a forbidden import) is fixed in the skeleton, moving the file or the import, before any logic; a fix that changes the shape is a deviation (step 4).
4. Implement against the sketch by replacing `not implemented` bodies; it is the contract. A deviation (a parameter, type or module it lacked) is a decision in the design record saying whether the sketch was wrong, a requirement was missed or the code overreaches; never absorb it silently.
5. Scrap on a pattern, not one instance: the same workaround in unrelated places, escape hatches to compile (`any`, casts, always-set optional fields), callers needing internal rules, two or more deviations of one shape. Subtract first (the new sketch is smaller before it grows), re-ground over what was built, redesign as if the new constraints held from day one, rerun step 2.
6. Use `references/module-design-record.md` as a checklist. Carry the chosen design, its reason and open risks into the acceptance report and merge request reviewer notes. Keep a separate design document only when requested or required by the project's ADR rules.

Reply: the chosen shape and interface, the losers and why (a table), the referee's verdict and where you disagreed, grafts with sources, deviations and scraps, the record path.
