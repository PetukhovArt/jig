---
name: smells
description: "Apply when judging whether a hunk is a code smell."
metadata:
  group: Review
---
# Smells

A smell is a heuristic with a known fix, never a hard violation. Report it as "possible <smell>" with the fix it implies, not as a style remark.

A smell an atom owns is judged by that atom: duplicated code and look-alike helpers `one-way`; repeated switches on one type `patterns`; speculative generality `do-less`; middle man, message chains and layers `reader-cost`; shared mutable data `shared-state`; feature envy, shotgun surgery and divergent change `module-depth` and `skills/jig/references/module-red-flags.md`; data clumps and primitive obsession skill `jig:domain-model`; a name that no honest word fits means the design is murky.
