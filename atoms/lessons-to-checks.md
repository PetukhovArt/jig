---
name: lessons-to-checks
description: "Apply when you catch yourself writing the same instruction a second time, or see a recurring correction or review finding."
metadata:
  group: Process
---
# Lessons to checks

- Fix at the highest level that works: architecture (one owner, one way, internals not importable), then a type, then a lint or hook whose error names the fix, then a test, and prose last. A structural fix replaces the instruction; the instruction was the symptom.
- A new check proves itself: it fails on the real mistake that prompted it.
- A rule that needs judgment stays text: make it more prominent and add an example of the failure.
- A UI miss the user reports (a broken layout, a screen off its reference, a missing state, a raw element where a shared component exists) becomes an eval case first, then a check at the highest level that works: the project's lint, else a `jig ui` check or an agent-view audit rule, else a line in `flows/ui.md`. A new check starts in observe mode (reported, never blocking) until it has run clean on real branches; the UI eval suite must not drop.
