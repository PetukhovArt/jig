---
name: perf
description: "measure, explain the limiter, fix, measure again."
---
# perf

**You own the measurement story. Plan, review, verify the numbers.**

Atoms: why-this-number, root-causes, prove-shippable.

1. Baseline on the user's scenario (a trace, profile or benchmark), several runs, production build mode; name what limits it before changing anything.
2. Order hypotheses: don't do it, don't repeat it, do less, do it later, do it while the user is not looking, do it concurrently, do it cheaper.
3. One change at a time, measured on the same scenario and machine, with run count and spread.
4. Runtime-visible change: the break-it in `flows/mr.md` runs the perceived-performance attacks at x1, x10 and x100 data; else `skip: not runtime-visible`. Then `flows/mr.md`, the numbers in the description.

Reply: baseline, post-fix number, delta with run count and spread, the limiter, the artifact paths.
