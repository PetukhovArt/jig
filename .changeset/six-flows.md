---
"jig": minor
---

`/jig` routes to six flows: `feature`, `bug-fix`, `ui`, `mr-watching`, `afk-mode` and `investigation`. The other twelve became variants in `flows/<flow>/<variant>.md` (refactoring, module design, prototype, deepening and custom work under `feature`; diagnose and perf under `bug-fix`; break-it under `ui`; metric climb, session pause and resume under `afk-mode`; eval under `investigation`), listed inside their flow by `npm run build`. The router reads six lines instead of eighteen.
