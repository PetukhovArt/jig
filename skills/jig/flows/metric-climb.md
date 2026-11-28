---
name: metric-climb
description: "improve one metric over many measured attempts until a stop predicate holds; a one-off slowness fix is perf."
---
# metric-climb

**You own the metric and the integrity of the experiment. Delegate the attempts, review them, keep only what the numbers prove.**

Atoms: why-this-number, prove-shippable, small-steps, shared-state, do-less.

1. Ground the workload (`flows/investigation.md`, how step): what moves the result (data size, history, state, concurrency) and a case that reproduces the complaint, else fix the reproduction first. Fix the metric, its better direction and a stop predicate pairing a target with a minimum iteration count ("at least 50% better and at least 10 iterations"): the user's numbers, else propose them.
2. Harness: one command printing the median of N runs with its error count and a count of work done; prove it sensitive (contrasting workloads separate), then freeze it. Record the baseline and a green regression suite first.
3. Attempts, one change and one measurement each: a hypothesis naming a mechanism from step 1 (a speed metric orders them as `flows/perf.md` step 2), made by a delegate with a tight brief, its diff reviewed by you; independent ones in parallel, each in its own agent worktree. Keep only a move past the noise with the suite green, else revert in full; one commit per kept win, staging only its files. `jig task-status log` every attempt (fields: `<root>/skills/jig-task-status/SKILL.md`: hypothesis, change, before, after, delta, tests, kept or reverted); read the log before each.
4. After several rejects change category or combine near-misses. Correctness and simplicity outrank the number. Stop when the predicate holds or the remaining ideas cost more than they can win; never relax the predicate. Then `flows/mr.md` with the kept commits in landing order.

Run `jig task-status open` in the session language before the reply.

Reply: metric and target, baseline to final with percent delta and run count, attempts (kept and reverted), each kept win in one line, the log, the next idea.
