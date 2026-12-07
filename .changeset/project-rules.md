---
"jig": minor
---

Project rules in `.jig/rules/*.md` (id, kind, paths, why, evidence), team or personal: `jig policy <kind> --for <files>` returns the ones that apply for a role's brief, with conflicts as questions; `jig rules sync` writes them for Claude Code, Cursor and `AGENTS.md`; `jig doctor` warns about a rule whose evidence is gone, and review reads the rules that match the change (#61)
