# Coliseum

Several candidates attempt the same artifact in parallel, a referee scores them, you pick a base and graft the best of the others into it. Use it when one attempt would lock in the wrong shape.

**Frame.** One prompt for all: the artifact and the grounding paths. A rubric of 3 to 6 concrete criteria that only you and the referee see. Each candidate gets its own output location: a worktree when it writes into the repository (the agent's own, or `git worktree add` then `jig worktree seed <dir>`), else `<tmp>/coliseum-<slug>/candidate-<n>/`. Two candidates; more only for more design directions worth covering.

**Fan out.** Spawn all in one message, in the background, each with its role file path, the task, the grounding and its output location. Candidate n runs on model n of the role's tier list (`references/roles.md`, `jig tiers`), wrapping around; with one model or no mapping, give each a different direction instead (minimal interface, maximal flexibility, trivial common caller, ports and adapters). A candidate that returns nothing is noted; one left means you design alone, say so.

**Cross-judge.** Once all finish, one subagent with agent `jig:referee`, on a model of its tier that wrote no candidate, gets the rubric, `references/module-red-flags.md` and the candidates by location label. It runs while you read every candidate end to end and score it per criterion; a disagreement with the referee means a bias or an ambiguous rubric, so look again.

**Pick and graft.** The base is the one a maintainer extends most easily without breaking its invariants; a tie goes to the smaller interface. Rewrite one or two parts of the losers into it by hand, never paste. Convergence is consensus; wild divergence means the Frame was under-specified: reframe and rerun, never average. Check the result per skill `jig:prove` (Prove shippable).

Output: the artifact, the base and why, the referee's verdict, each graft with its source, what was rejected, dropouts, the verification result.
