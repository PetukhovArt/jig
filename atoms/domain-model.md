---
name: domain-model
description: "Apply when writing stateful logic, designing types, naming a new field or term, or when code branches a lot on the same shape."
metadata:
  group: Design
---
# Domain model

- The sign you skipped this: a feature that grows an if/else chain by one more branch. Put the domain in a structure (a union, a state machine, a registry) so illegal states cannot be written.
- Before you name a new field, prop, type, event or label, find the glossary nearest to the files you change: `GLOSSARY.md` (or `*glossary*.md`) in their directory or one above, or the one a glossary map assigns to it. Take the name from it; a word on its `_Avoid_` / `Avoid:` line is wrong for that concept. Ticket wording is the user's language, not the code's. No glossary: nothing to do, ask nothing.
- Fields meaningful only in some states become one variant per state (atom `typescript`).
- A model whose rules live in outside functions is anemic: move the rule onto the data it guards. A DTO at a boundary stays plain.
