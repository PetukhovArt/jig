---
name: to-gherkin
description: "Writing acceptance: Gherkin scenarios or an HP/ALT/EXC list."
argument-hint: "<stories or behavior to cover> <source: spec, code path, merge request, running app> [target folder]"
---

# To Gherkin

Writes the acceptance of a behavior in one of two forms:

- **Behavior catalog**: markdown pages with one fenced ```` ```gherkin ```` block per scenario, kept in the project. The default when the project already keeps a catalog, when the task changes several stories, or when the user asks for one.
- **Acceptance list**: for a small task (one story, a few branches, read in one screen). No files: the list lives in the task's todo, the brief of agent `jig:verifier` and the merge request description.

Terms: a **section** (`S1`, `S2` …) groups the scenarios of one happy path inside a story; a **step line** is one `Given` / `When` / `Then` line.

## Scenario ID

Every scenario and every list item has an ID, and the ID is the contract between the text, the run and the proof:

- The replay step that drives the scenario in the running app (the named use case of the app control tool) carries the ID as its name.
- Agent `jig:verifier` checks each ID by running it and records it as one `items` row in `jig pre-mr verdict --report <file>`. Workers report evidence per ID.
- The ID is unique in the catalog. In the default layout it is `<story folder>/<id in the title>`, for example `us-01/HP02-ALT-01`; a project scheme whose IDs are already unique uses them as they are.
- An acceptance list uses `HP-1`, `ALT-1`, `EXC-1` …

An ID never changes meaning. A changed behavior rewrites its scenario under the same ID; a removed one frees its ID only after its replay step is deleted.

For each key guarantee in either form, name the measurable outcome and an independent observation that would expose a false success. A success banner alone cannot prove persistence. When no independent read is available, mark the guarantee unverified.

## Acceptance list

One line per item: the ID, the action, the visible end state.

```
HP-1   Save two records. A second session reads both IDs exactly once.
ALT-1  Retry the same save after a timeout. A fresh export still lists each ID once.
EXC-1  Save with an expired revision. The editor reports a conflict and a fresh read shows the other writer's revision unchanged.
```

`HP` is the main path, `ALT` an alternative path to the same goal, `EXC` an error or refusal the user sees. Step lines follow [references/style.md](references/style.md) in one sentence. Done when every user-visible branch of the task is an item or named out of scope.

## Behavior catalog

Step line wording: [references/style.md](references/style.md). The layout when the project has none: [references/layout.md](references/layout.md).

1. **Find the project's conventions.** Search for a scenario guideline and for existing scenarios (```` ```gherkin ```` fences, `.feature` files). Several layouts: follow the one the most recent commits use. None: `references/layout.md`, in `docs/scenarios/` unless the project's docs folder says otherwise. Done when you can state the folder, frontmatter, ID scheme, tags and keyword language you will write.
2. **Read the stories and the terms.** The story text, its acceptance notes, and the nearest glossary (skill `jig:domain-model`): glossary terms are used as written. Done when every story to cover has its text in hand.
3. **Collect the behavior per story** from the source, not from memory, and only what a user can observe:
   - Existing behavior (code, running app): copy every UI string (labels, tooltips, notifications, empty states, errors) verbatim from the code or the screen.
   - Target behavior (a spec, the task, the user's decisions): write what the user will see; a UI string the source does not fix yet is marked unconfirmed and replaced with the real text once the code has it.
   Done when every user-visible branch of each story (main path, each alternative, each error or refusal) is a planned scenario or named out of scope.
4. **Group and number** as step 1 found; in the default layout one section holds one happy path with its alternatives and exceptions. Done when every planned scenario has an ID and no ID repeats.
5. **Write the files.** A scenario the source contradicts is rewritten in place, under its ID, not appended next to it. Done when every planned scenario is in a file and no contradicted one is left.
6. **Validate** from the project directory: `node "<skill dir>/scripts/check-scenarios.mjs" <scenarios folder>` (Node 18+). It checks frontmatter and step lines (English or Russian keywords), and for the default ID scheme the tag, uniqueness and numbering per story folder `us-NN`. Exit 0 prints `ok: …`; exit 1 lists `file:line: message`; exit 2 is a missing or wrong folder. Fix and rerun until exit 0. For `.feature` files run the project's Gherkin runner in dry-run mode instead.
7. **Report** a table `story | file | scenario IDs | out of scope | unconfirmed`. Unconfirmed lists every claim the source did not confirm: marked, not dropped. Below it, name other scenario layouts step 1 found.

## Out of scope

- Stories, specs and traceability matrices (`/to-spec` writes a spec).
- Step definitions and test code. The replay steps belong to the app control tool.
- Invented UI text: a string no source shows is reported as unconfirmed.
