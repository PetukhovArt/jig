---
name: deepening
description: "find module deepenings in a scope (paths, a merge request, a branch, a scan card), show them as an HTML report, then design and refactor the one the user picks."
---
# deepening

**You own the candidates. The user picks one. Design and refactoring do the rest.**

Skills: design, code, docs, worker.

1. Scope: paths (the modules under them), a merge request or branch (the files its diff changes plus their importers), or a card `<report path>#<card id>` of this flow's report or an architecture scan (the chosen candidate: check its `file:line` evidence, then grill it in step 5). None named: the current branch against its base; empty is a question to the user.
2. Ground: the glossary (`GLOSSARY.md`, `*/glossary/*`), the ADRs (`*/adr/*`), the `stratum.config.jsonc` layers and rules as constraints; an unfamiliar scope: `flows/investigation.md`, how step, first.
3. Scan: agent `jig:deepener` in mode `scan` with the scope, grounding and skill `jig:design` (Module depth); a large scope gets one per part, up to four in parallel, merged and deduplicated by you. Spot-check each candidate's `file:line` claims and deletion test.
4. Report: one HTML file in the OS temp dir per `references/deepening-report.md`, opened for the user, its absolute path in the reply. A candidate that contradicts an ADR stays only if the friction justifies reopening it, marked on its card.
5. Ask which candidate to take (skill `jig:worker` (Questions)) with your recommendation, no interface before the pick; afk takes the recommendation. Grill it as `skills/grill/SKILL.md` does (constraints, dependencies, what sits behind the seam, surviving tests). Terms and ADRs per skill `jig:domain-model`: a deepened module named after a concept missing from the glossary adds the term (create `GLOSSARY.md` if none); a sharpened term is updated in place. A rejection with a reason a future scan needs: offer an ADR; "not now" gets none.
6. `flows/feature/module-design.md` with the grilling as grounding, then `flows/feature/refactoring.md` against the shape; it ends with `flows/mr.md`.

Reply: scope, report path, candidates in one line each, the pick and why, settled and open decisions, glossary and ADR edits, then the replies of `module-design` and `refactoring`. Stopped after the report: your recommended candidate and its resume command from the card.
