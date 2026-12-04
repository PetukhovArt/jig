---
name: bug-fix
description: "reproduce, find the root cause, fix, prove; also a cause found without a fix, and slowness."
---
# bug-fix

**You own this task. Loop first, cause second, fix last.**

Skills: prove, design, tests.

Variants: when the task fits one, read it and follow its steps instead of these.
<!-- variants:start -->
- `flows/bug-fix/diagnose.md` (diagnose): find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix.
- `flows/bug-fix/perf.md` (perf): measure, explain the limiter, fix, measure again.
<!-- variants:end -->

`references/diagnosis.md` governs steps 1, 3, 5 and 6.

1. Write the correct behavior as a scenario or an acceptance item (skill `jig:to-gherkin`): the broken scenario of the behavior catalog when it has one, else a new one. Build a loop named by its ID that goes red on the bug on the surface where the user sees it (phase 1): one command you ran shows the exact symptom.
2. `jig ui scope`, as `flows/ui.md` says (the bug shows in the UI or the fix changes what the user sees). UI, app control: reuse the scenario's replay step or record the reproduction path as a replay step named by its ID; the loop drives the app. No app control: `skip: no app control`, the loop is a test or script. No UI: `skip: UI not touched`. A fix that changes what the user sees is built and proved per `flows/ui.md`, the bug's screenshot as its reference.
3. Understand the area (`flows/investigation.md`, how and why steps), then minimize, hypothesize, instrument (phases 2 to 4) to the first place the system went wrong.
4. Name the fact the fix is safe because of (skill `jig:design` (Change impact)). A fix crossing a function boundary: `flows/feature/module-design.md` first; else `skip: the fix stays inside one function`.
5. Fix at the root, every instance; a fix over several modules goes to a delegate as in `flows/feature.md` step 5. A regression test when a cheap local test path exists and skill `jig:tests` allows it: committed before the fix, seen failing for the bug's reason; else `skip: <reason>`, the loop is the proof.
6. Rerun the loop: red before, green after; clean up (phase 6). The scenario ID of step 1 goes to agent `jig:verifier` in `flows/mr.md`.
7. `flows/mr.md`: its review (`jig-review`, mode `pre-mr`) and cleanup always run; the rest only when a merge request is wanted.

Reply: what was broken, the root cause with `file:line` and the hypothesis that held, the fix, how you verified it; the failing-then-passing loop output verbatim.
