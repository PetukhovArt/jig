---
name: jig-explain
description: "Explain the current topic visually: pseudocode, call trees, file trees, diagrams."
disable-model-invocation: true
---

Help the user understand the current topic visually. Skip the preamble, keep prose brief, and pick the smallest view that makes the key point. Place each visual next to the short text it supports and keep only the calls, files, props, states and boundaries the current question needs. Use one view or several; rarely all.

- **Pseudocode** for branching logic only. A lifecycle or startup sequence (connect, retry, attach, quit, relaunch) hides its loop back in indented lines: draw it as a graph of states.
- **Call tree** (indented names) for runtime control flow.
- **Component tree** for UI structure, with the state and module boundaries that matter.
- **Shallow file tree** with a one-line responsibility per entry, for file ownership or a broad refactor.
- **`diff` block** when the point is what changes and the surrounding shape already exists: the same trees and pseudocode with `+` and `-` lines.
- **A whole block** when most of it is new, when omitted context would hide ownership or order, or when the user needs a copyable target shape.
- **mermaid-ascii** for component interaction, control flow, data flow and state lifecycles. Always run it, never hand-draw and never emit a ```mermaid block (this view is for the terminal). It renders `graph` only: a message exchange is a graph with labelled edges, a lifecycle a `graph TD` of states, no sequence diagrams. Keep a graph under about 8 nodes and split otherwise. Write the graph to a file in the temp dir with the agent's file-write tool (`graph LR`, then one edge per line such as `User-->|prompt|UI`), run `mermaid-ascii -f <temp dir>/graph.mmd`, and paste the raw output into a ```text block. A file works in every shell, where `printf ... | mermaid-ascii` needs bash. The binary is optional: when missing, say so, give the install (prebuilt zips at https://github.com/AlexanderGrooff/mermaid-ascii/releases, or `go install github.com/AlexanderGrooff/mermaid-ascii@latest`) and explain with the other views.
