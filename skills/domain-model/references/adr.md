# ADR format

Glossary rules: [terms.md](terms.md).

ADRs are numbered `0001-slug.md` in `docs/adr/`. With a glossary map, a decision inside one context goes to that context's `docs/adr/`; a decision across contexts goes to the root one. Prose in the language of the project's docs.

## Template

```md
# {Short title of the decision}

{One to three sentences: the context, what we decided, and why.}
```

One paragraph is enough. The value is the record that a decision was made and why.

Optional, only when they add something:

- `Status` frontmatter (`proposed | accepted | superseded by ADR-NNNN`), when decisions get revisited.
- **Considered options**, when a rejected alternative is worth remembering.
- **Consequences**, when a downstream effect is not obvious.

## When to offer one

All three must hold:

1. **Hard to reverse**: undoing it costs at least a working day. Below that the team re-decides in an afternoon.
2. **Surprising without context**: a reader of the code would ask "why on earth this way?"
3. **A real trade-off**: there were genuine alternatives and one won for stated reasons.

Check with the name-the-rejection test: name the option the ADR rejects, the cost of reversing, and what a reader would assume instead. Any of the three missing: no ADR.

Qualifies:

- Architectural shape: "the write model is event-sourced, the read model is projected into Postgres".
- Integration between contexts: "Ordering and Billing talk through domain events, not HTTP".
- Technology with lock-in: the database, message bus, auth provider; not every library.
- Boundary and scope: "only the Customer context owns customer data; others hold its ID". The explicit no is as valuable as the yes.
- A deliberate deviation from the obvious path: "plain SQL instead of an ORM because X". It stops the next engineer from "fixing" it.
- A constraint the code does not show: compliance, a partner's latency contract.
- A non-obvious rejection: "considered GraphQL, chose REST because X".

Not an ADR:

- A requirement ("the endpoint accepts field X"): that is the spec.
- A term definition: that is the glossary.
- An edit to an accepted ADR: a changed decision is a new ADR that supersedes the old one, which is marked superseded and keeps its number.

## Findings

For a review of ADRs against the code:

- **Dead**: the decision is gone from the code; mark it superseded or delete it.
- **Never qualified**: it fails the name-the-rejection test; a deletion candidate.
- **Missing**: a decision visible in the code that passes all three conditions and has no record; propose one with a drafted body. The default is no ADR.
- **Misplaced**: decision prose in ordinary docs (README, module docs); it belongs in an ADR.

A finding proposes; humans write ADRs at decision time. Evidence: the ADR file and the code `file:line` that shows the decision present or absent.
