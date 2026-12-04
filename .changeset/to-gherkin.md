---
"jig": minor
---

New skill `jig:to-gherkin` writes acceptance before code: Gherkin scenarios in the project's behavior catalog (its own layout, or a default HP / ALT / EXC layout with a validator script), or for a small task an HP/ALT/EXC acceptance list with no files. A scenario ID is also the name of the replay step that drives it in the app; the `feature` and `bug-fix` flows write their acceptance with it, and agent `jig:verifier` checks and reports each ID.
