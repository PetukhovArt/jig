---
name: feature
description: "build new behavior with the right data shape and prove it on the running product."
---
# feature

**You own the design. Delegate the code, review its diff, verify.**

Atoms: design-it-twice, domain-model, patterns, system-edges, do-less, effects, small-steps, shared-state, change-impact, prove-shippable, typescript, ux (UI touched).

1. Understand the area (`flows/investigation.md`, how step) and reuse what exists (atom one-way). New names come from the nearest glossary, not the ticket.
2. `jig ui scope`, as `flows/ui.md` says; that flow owns the UI part of the steps below, this one keeps data and behavior. No UI: `skip: UI not touched` for step 3 and the UI part of step 6. No app control: `skip: no app control` likewise.
3. UI: replay the feature's use case from the behavior catalog; missing: describe it there and record the click path to its screen.
4. Interface: `flows/module-design.md` (a fork settled by running something: `flows/prototype.md`). Name the fact the change is safe because of (atom change-impact). Then the throughput checkpoint, one todo item each, `n/a: <reason>` allowed: blocking first steps, independent workstreams, shared writes (split first), smallest decomposition.
5. Delegate the code; never `skip`. Brief: owned files, data shape, new names with glossary path and line, success check, atom paths. Coupled code has one owner in the current checkout; independent workstreams get parallel delegates, each in its own agent worktree. Review each diff yourself; a fix round goes to a fresh delegate.
6. Verify on the user's surface, each unit before the next. UI: drive the app, extend step 3's use case to the end state, check the worst-case data of atom `ux` through the data boundary. Update the behavior catalog if the project has one.
7. `flows/mr.md`: its review (`jig-review`, mode `pre-mr`) and cleanup always run; the rest only when a merge request is wanted.

Reply: what you built, what you chose and why (a table for alternatives), the throughput checkpoint, how you verified, open decisions.
