---
name: feature
description: "build new behavior with the right data shape, or change structure (refactoring, deepening, a new interface, a design fork, large cross-cutting work), and prove it on the running product."
---
# feature

**You own the design. Delegate the code, review its diff, verify.**

Skills: design, do-less, code, worker, prove, ux (UI touched).

Variants: when the task fits one, read it and follow its steps instead of these.
<!-- variants:start -->
- `flows/feature/custom-flow.md` (custom-flow): an epic, large cross-cutting work, or no flow fits: frame it, design its workflow, delegate each unit as an experiment, leave a decision trail.
- `flows/feature/deepening.md` (deepening): find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks.
- `flows/feature/module-design.md` (module-design): ground, sketch two shapes in parallel, pick by depth, implement against the sketch.
- `flows/feature/prototype.md` (prototype): settle a design decision with a throwaway instrument.
- `flows/feature/refactoring.md` (refactoring): change structure, keep behavior, prove equivalence.
<!-- variants:end -->

1. Understand the area (`flows/investigation.md`, how step) and reuse what exists (skill `jig:do-less` (One way)). New names come from the nearest glossary, not the ticket (skill `jig:domain-model`).
2. `jig ui scope`, as `flows/ui.md` says; that flow owns the UI part of the steps below, this one keeps data and behavior. No UI: `skip: UI not touched` for the UI part of steps 3 and 6. No app control: `skip: no app control` likewise.
3. Acceptance before code, skill `jig:to-gherkin`: scenarios in the behavior catalog for each behavior the feature adds or changes, or an HP/ALT/EXC acceptance list for a small task. Each scenario ID or item is a todo item until step 6 proves it. UI: replay the nearest existing scenario to reach the screen; missing: record the click path as a replay step.
4. Interface: `flows/feature/module-design.md` (a fork settled by running something: `flows/feature/prototype.md`). Name the fact the change is safe because of (skill `jig:design` (Change impact)). Then the throughput checkpoint, one todo item each, `n/a: <reason>` allowed: blocking first steps, independent workstreams, shared writes (split first), smallest decomposition.
5. Delegate the code; never `skip`. Brief: owned files, data shape, new names with glossary path and line, success check, the skills to load. Coupled code has one owner in the current checkout; independent workstreams get parallel delegates, each in its own agent worktree. Review each diff yourself; a fix round goes to a fresh delegate.
6. Verify on the user's surface, each unit before the next. Run each scenario ID or acceptance item and keep its output. UI: drive the app to each scenario's end state and save the path as a replay step named by the scenario ID; check the worst-case data of skill `jig:ux` through the data boundary. A scenario the build changed is rewritten under its ID; an unconfirmed UI string gets the real text.
7. `flows/mr.md`: its review (`jig-review`, mode `pre-mr`) and cleanup always run; the rest only when a merge request is wanted.

Reply: what you built, what you chose and why (a table for alternatives), the throughput checkpoint, how you verified, open decisions.
