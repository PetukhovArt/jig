---
name: reader-cost
description: "Apply when shaping or reviewing code that is hard to trace."
metadata:
  group: Review
---
# Reader cost

- Test: can a new reader answer "where does X come from?" and "what can change X?" in under 30 seconds?
- A function or module whose whole body delegates onward has no logic of its own: inline it into its consumer.
- An abstraction with exactly one consumer is a layer to remove, unless it is a seam (dependency injection, a test boundary, a package's public index).
- A cut must lower the number of layers, branches or names a reader holds. If it does not, revert it.
