---
name: to-spec
description: "Turn the current conversation and the code into a spec (a PRD), without interviewing the user."
disable-model-invocation: true
argument-hint: "[feature name] [where to save: a docs folder, an issue or a merge request]"
---

# To spec

`<root>` is `${CLAUDE_PLUGIN_ROOT}`, else two directories above this file.

Write a spec from what the conversation and the code already hold. Do not interview the user: a gap you cannot fill from them goes to **Open questions** in the spec. To settle decisions first, the user runs `/grill`.

1. **Read the area.** The code the feature touches, its callers, the nearest glossary and the ADRs there. Done when every module the feature changes is named with a path you opened.
2. **Sketch the modules** to build or change. Look for a deep module: a lot of behavior behind a small interface that rarely changes and is tested in isolation (`<root>/skills/jig/references/deep-modules.md`). Done when each module has its interface in one line.
3. **Write the spec** from the template below, in the glossary's terms (skill `jig:domain-model`). Done when every section is filled or says "none".
4. **Save it** to the first that applies:
   - the feature's docs folder, when the project keeps one;
   - the issue or merge request the user named: the forge CLI per `<root>/skills/jig/references/forge.md`, or the tool the environment gives for their tracker;
   - `.jig/runs/specs/<YYYY-MM-DD>-<feature>.md` (git ignores `.jig/runs/`).
   Reply with the path or link and the open questions.

## Template

```md
# <Feature>

## Problem
The problem the user faces, from the user's side.

## Solution
The solution, from the user's side.

## User stories
1. As a <actor>, I want <feature>, so that <benefit>.
One story per behavior the feature changes, for every actor.

## Implementation decisions
- The modules to build or change, and their interfaces.
- Architectural decisions, schema changes, API contracts, specific interactions.
- Technical clarifications from the developer.
No file paths or code: they go stale.

## Testing decisions
- What a good test checks here: external behavior, not implementation.
- Which modules get tests, and the existing tests to copy from.
- Acceptance: each story becomes scenarios or an HP/ALT/EXC list when it is built (skill `jig:to-gherkin`).

## Out of scope
What this spec does not cover.

## Open questions
Each gap the conversation and the code did not settle.
```
