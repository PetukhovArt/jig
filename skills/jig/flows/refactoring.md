---
name: refactoring
description: "change structure, keep behavior, prove equivalence."
---
# refactoring

**You own the contract. The structure changes. The behavior does not.**

Atoms: reader-cost, smells, do-less, one-way, dead-code, automate-repeats, patterns, effects, change-impact, small-steps, prove-shippable.

1. Pin the behavior first: a test, a characterization test or a use case replay that passes now. Its assertions stay; only imports and names may change.
2. Name the target shape as types and module boundaries, in glossary terms (skill `jig:domain-model`), before moving code (`flows/module-design.md` across a function boundary), building on a shared module that exists. Delete dead code first, then move in small green steps, migrating callers and deleting the old way in the same wave. A step that did not lower reader cost is reverted.
3. Prove equivalence: the same pin, a type check and the project's tests on the touched area. Then `flows/mr.md`.

Reply: the structure that changed, the pin and the equivalence proof, the reader-cost change (layers, names, files), what shipped and what you reverted. No new behavior.
