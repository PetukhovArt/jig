---
"jig": minor
---

Evals gain proofs: `evals/proof.mjs run <part>` compares a part of jig against jig without it (or no plugin) on its declared model across efforts, and `check` reports which parts are proven, stale or missing. `scripts/context-budget.mjs` fails `npm run check` when the text jig adds to a session or a routed flow grows past its budget. `run-local.mjs --case` takes a comma list.
