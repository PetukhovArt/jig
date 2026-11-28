---
name: diagnose
description: "find the cause of a symptom without fixing it, from a live process or a captured artifact; the fix is bug-fix."
---
# diagnose

**You own the diagnosis, not the fix. Instrument or query, don't theorize from source.**

Atoms: root-causes, why-this-number, evidence, context-window.

1. Diagnosed means a mechanism at `file:line`, confirmed by an observation that would have differed if it were false. Run `references/diagnosis.md` phases 1 to 4 on a live process, or read a captured artifact (cpuprofile, heapsnapshot, trace, log dump) without re-running it. A before-and-after pair is diffed; a single capture yields its strongest hypothesis, labeled so.
2. Map the finding to source (file, symbol, the allocating or scheduling line); unmapped frames: resolve the symbols or say the artifact lacks them. Remove every probe you added.

Reply: the signal or artifact and its format, the reduced finding, how the mechanism was proven, the source location, the artifact paths. The fix goes to `flows/bug-fix.md` or `flows/perf.md`.
