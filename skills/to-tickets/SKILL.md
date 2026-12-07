---
name: to-tickets
description: "Split a plan or epic into vertical-slice tickets."
argument-hint: "<plan or spec: the conversation, a file, an issue link>"
---

# To tickets

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file.

Split a decided plan into tickets an agent can pick up one at a time. Each ticket is a **vertical slice**: a thin path through every layer, done and checkable on its own. A plan with open decisions goes to `/grill` first.

**Role mode**: you run as a role (agent `jig:splitter`, or a session the runner started with a role) and no person answers. Do steps 1 to 3, skip 4 and 5: the runner creates the tickets after the owner approves. In the report, each slice in dependency order with `n`, `title`, `body` (the template below without Blocked by), `acceptance` (`kind`, `id`, `scenario`), `blockedBy` (the `n` of earlier slices) and `for`: `factory` when an agent can build and verify it alone, `person` with `why` otherwise. A task that cannot be cut into slices that each verify alone: STATUS `question` with the reason and the cut you recommend.

## 1. Gather the plan

Work from the conversation. A ticket reference (number, link, path): read its full body and comments. Done when you can state the plan's goal and its user stories.

## 2. Read the code

Read the area the plan touches, the nearest glossary and the ADRs there. Ticket titles and bodies use the glossary's terms (skill `jig:domain-model`) and respect the ADRs. Look for a prefactoring that makes the change easy: it becomes the first ticket. Done when each layer the plan crosses is named with a path you opened.

## 3. Draft the slices

- Each slice delivers a narrow but complete path through every layer it needs (schema, API, UI, tests).
- A finished slice can be demonstrated or checked on its own.
- A prefactoring goes first.

A **wide refactor** (a mechanical change whose call sites span the codebase: renaming a column, retyping a shared symbol) cannot land green as one vertical slice. Slice it expand-migrate-contract:

1. **Expand**: add the new form next to the old; nothing breaks.
2. **Migrate**: move call sites in batches sized by blast radius (per package or directory), one ticket per batch, each blocked by the expand. CI stays green because the old form still exists.
3. **Contract**: delete the old form once no caller remains, blocked by every batch.

Batches that cannot stay green alone share an integration branch, and a final integrate-and-verify ticket depends on all of them: green is promised only there.

## 4. Agree on the breakdown

Show the slices as a numbered list: title, blocked by, the user stories it covers. Ask whether the granularity is right, the dependencies are right, and any slice should merge or split. Iterate until the user approves. Nothing is published before that.

## 5. Publish

Find the tracker: the one the user named; else the forge's issues (`<root>/skills/jig/references/forge.md`, "Create an issue"); else ask which tracker and which tool reaches it. Use the tracker's own label and template conventions when the project has them; they win over the template below. Publish in dependency order, blockers first, so "Blocked by" cites real references.

```md
## Parent
<parent title and reference, when there is one>

## What to build
The end-to-end behavior of this slice, not layer by layer. No file paths or code: they go stale. A prototype snippet that fixes a decision more precisely than prose (a state machine, a schema, a type shape) may be inlined, marked as from the prototype.

## Acceptance
- [ ] HP-1 <action>: <visible end state>
- [ ] EXC-1 <cause>: <visible reaction>
(the HP/ALT/EXC list of skill `jig:to-gherkin`, or the catalog's scenario IDs)

## Blocked by
<reference of each blocking ticket, or "None, can start now">
```

Leave the parent ticket unchanged. Reply with the published references in dependency order.
