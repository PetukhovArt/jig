---
name: domain-model
description: "Apply when naming a type, field or term, when an if/else grows on one shape, or for an ADR-level decision."
metadata:
  kind: discipline
---

# Domain model

## Discipline

Apply it every time you write a name or a stateful shape.

- Take names from the nearest glossary: `GLOSSARY.md` (or `*glossary*.md`) in the directory of the files you change or one above, or the one `GLOSSARY-MAP.md` assigns to them. A word on a term's `_Avoid_` line is wrong for that concept. Ticket wording is the user's language, not the code's. No glossary: nothing to look up.
- A feature that grows an if/else chain by one more branch is the sign of a missing model. Put the domain in a structure (a union, a state machine, a registry) so an illegal state cannot be written.
- Fields that mean something only in some states become one variant per state (skill `jig:code` (TypeScript)).
- A rule that lives in outside functions makes the model anemic: move the rule onto the data it guards. A DTO at a boundary stays plain.

## Procedure

Run it when the model changes: a new or sharpened term, a conflict with the glossary, a decision that may deserve an ADR. Reading the glossary for a name is the discipline above, not this procedure.

Formats: glossary and map in [references/terms.md](references/terms.md), ADR and its threshold in [references/adr.md](references/adr.md).

### Where the files live

- One context: `GLOSSARY.md` at the root, ADRs in `docs/adr/`.
- Several contexts: `GLOSSARY-MAP.md` at the root lists them; each context has its own `GLOSSARY.md` and `docs/adr/`; root `docs/adr/` holds decisions that span contexts. Unclear which context a topic belongs to: ask.
- Create files lazily: the root `GLOSSARY.md` with the first resolved term, `docs/adr/` with the first ADR. Splitting one glossary into a map needs the user's consent.
- Only `CONTEXT.md` exists: it is the glossary under an old name; keep writing into it and offer the rename. Both exist: `GLOSSARY.md` wins; offer to fold `CONTEXT.md` into it.

### Discussing terms

- A term that conflicts with the glossary: say so at once, with the definition. "The glossary defines `cancellation` as X, you seem to mean Y. Which one?"
- A vague or overloaded word: propose one precise term. "By `account`, do you mean `Customer` or `User`?"
- A relationship between concepts: test it with a concrete edge-case scenario that forces a boundary. "One item of three was cancelled. Is it still an `Order`, or a `PartialReturn`?"
- A claim about how the code works: open the producer and the consumer and compare. A contradiction goes to the user with `file:line`.
- A resolved term goes into the glossary right away, while the reason is fresh.

### ADRs

Offer an ADR only when it passes the three conditions in [references/adr.md](references/adr.md). Write it when the decision settles, not while it is argued: a reader takes a recorded draft for a settled choice. Number it as the highest number in its `docs/adr/` plus one.
