---
name: design-it-twice
description: "Apply when facing a novel module interface, data shape or architectural decision with no precedent in the codebase, or when a new requirement lands in an existing design."
metadata:
  group: Design
---
# Design it twice

- Name the data shape before writing logic. When the data structure is right, the surrounding code becomes obvious.
- For a novel decision, sketch two or three structurally different options (types and signatures, not prose) and compare them side by side before committing. Record the losing options and why they lost, one line each.
- A new requirement: redesign as if it had been foundational, propagate it through every reference, then deliver the redesign in small steps.
- A decision you can settle by running something is settled by a prototype, not by debate.
