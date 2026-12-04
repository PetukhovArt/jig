# Glossary format

ADR rules: [adr.md](adr.md).

`GLOSSARY.md` holds the language of one bounded context: a list of canonical terms. An agent reads it to pick up the domain. A term names a domain concept, not a code symbol: when the code calls the concept something else, that is a Diverged finding, never a reason to drop the term.

## Structure

```md
# {Context name}

{One or two sentences: what this context is and why it exists.}

## Language

**Order**
A customer's request to buy one or more items.
_Avoid_: Purchase, Transaction

**Invoice**
A request for payment for an **Order**, sent to its **Customer** after delivery.
_Avoid_: Bill, Payment request
```

Each term is a block, not a table row: diffs stay clean and long definitions stay editable.

- **Term**: bold, written as the code identifier writes it (type, field, URL segment) when the code has one.
- **Definition**: one or two sentences in the language of the project's docs. Say what the term is, not what it does: "A person or organization that places an **Order**", not "Processes orders and stores contacts". Behavior, API and examples belong to the spec or the code.
- **`_Avoid_`**: synonyms not to use, in every language the team writes. Omit the line when there is nothing to avoid.

## Rules

- Be opinionated: of several words for one concept, pick the best and list the rest under `_Avoid_`.
- Only terms of this domain. A general programming concept (timeout, error type, utility pattern) stays out even if the project uses it heavily.
- Group terms under subheadings when clusters appear; one cohesive area stays a flat list.
- Bold another glossary term inside a definition, and let the sentence say how the two relate.
- No implementation details: the glossary is not a spec, a scratch pad or a decision log.

## Several contexts

`GLOSSARY-MAP.md` at the root lists the contexts, where each lives and how they relate:

```md
# Glossary map

## Contexts

- Sales (`src/sales/GLOSSARY.md`): takes orders and talks to the customer
- Fulfillment (`src/fulfillment/GLOSSARY.md`): picks and ships
- Billing (`src/billing/GLOSSARY.md`): invoices and payments

## Relationships

- **Sales → Fulfillment**: Sales emits `OrderPlaced`; Fulfillment consumes it to start picking.
- **Fulfillment → Billing**: Fulfillment emits `ShipmentDispatched`; Billing consumes it to invoice.
- **Sales ↔ Billing**: shared types `CustomerId`, `Money`.
```

Keep the map current: a new context gets its line and its relationships in the same change that creates its glossary.

## Homonyms

One term with two meanings in two contexts:

- One glossary: two entries, each with the context in parentheses: `**Order** (Sales)`, `**Order** (Fulfillment)`.
- A map: each context file has its own entry, no suffix. A term that starts carrying two meanings in one glossary is the signal to split into a map, with the user's consent.

## Findings

For a review of a glossary against the code:

- **Diverged**: the code carries the concept under another name. One side gets renamed; the human picks which.
- **Dead**: the concept is gone: no symbol carries it under any name, no doc or ADR cites it. Rule out Diverged first.
- **Missing**: a domain concept repeated across the code under one consistent name, absent from the glossary.
- **Synonyms**: two names in code for one concept; one is a rename candidate.
- **Format**: the file breaks the rules above. A term cross-linked from another context's glossary belongs in the map.

A finding proposes a diff; the glossary is the team's dictionary and the human applies it. A finding that removes or renames a term lists every ADR and doc that cites it (`file:line`). Evidence: the glossary line and the code `file:line`, or the empty search for a dead term.
