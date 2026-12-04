---
"jig": minor
---

New skill `correct` (`/jig:correct`): finds the mistakes agents keep repeating in a repository (reverts and fixups, the user's follow-up corrections in past sessions, review threads, `jig loop` repeats), groups them into classes seen at least twice and fixes each at the highest level that works (structure, type, lint, test, prose last), proven on the real past mistake, with a `Rule → enforced by` table in the instruction file. `jig correct inputs` collects the git and host-session sources. It replaces the `lessons-to-checks` atom and the improvement-loop reference.
