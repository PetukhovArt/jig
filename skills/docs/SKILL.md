---
name: docs
description: "Apply when writing a Markdown document or text an agent runs on: README, docs, ADR, a skill, a flow, AGENTS.md or CLAUDE.md."
user-invocable: false
metadata:
  kind: discipline
---

# Docs

## Docs

- A doc exists only if it says what the code cannot: intent, decisions and their reasons, how to run things, terms of the domain. A claim that restates the code drifts: delete it or link to the code.
- Every claim must hold today. A claim that no longer matches the code is a bug in the doc.
- An ADR records one decision that was hard to reverse, its context, the options and why the others lost. A routine choice is not an ADR.
- A glossary term has one meaning across the code, the docs and the conversation. Synonyms for one concept are a finding.
- Text an agent runs on: section Writing for agents.

## Writing for agents

The goal is predictability: the agent takes the same process every run.

- The no-op test, sentence by sentence: does this line change behavior against the model's default? If not, delete the whole sentence. An intensifier ("be thorough") fails it too.
- Tell the agent what to do. Give the reason only when the rule is confusing without it.
- Prompt the positive target. A prohibition drags the forbidden behavior into context; keep one only as a hard guardrail, paired with what to do instead.
- Every step ends on a completion criterion the agent can check. A vague end ("understand the area") invites stopping early; sharpen it before anything else. Demanding criteria ("every caller accounted for") force the legwork.
- One meaning lives in one place. A copy drifts and inflates the meaning's weight; point to the source by path instead.
- The environment is a source of truth: scripts, config, directory layout, `--help`. Restate only what looking cannot find: the unwritten convention, the reason, the gotcha.
- A pointer (a description, an index line, a line naming a file) decides when the agent reads the material. Front-load its leading word, one trigger per case it covers, no synonyms for one case. Material every run needs sits inline; the rest sits behind a pointer. Split a file near 200 lines.
- Reuse a word the model already knows (tight, red, lever) over a coined term. Use one term per concept everywhere.
- A rule a check can enforce becomes the check (skill `jig:correct`); the prose goes.
- Validate after editing: frontmatter has name and description, every referenced file and name exists. Prove a behavior change by running the agent on a task, not by rereading the text.
