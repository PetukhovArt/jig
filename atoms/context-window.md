---
name: context-window
description: "Apply when context fills up: large outputs, long files, repeated reads, fan-out work."
metadata:
  group: Process
---
# Context window

Bulk reading goes to a subagent, which you own (non-negotiables of `skills/jig/SKILL.md`). Beyond them:

- Search first, then read the range of a long file, not the whole file.
- One subagent per independent unit of work. A fix round or a retry goes to a fresh subagent with a consolidated brief, not to a resumed one.
- Cap scope per phase: name the files a phase may touch and stop when the phase is done.
