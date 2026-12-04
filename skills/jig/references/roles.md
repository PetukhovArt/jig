# Role index

- agent `jig:breaker` (`agents/breaker.md`, sonnet/high): jig break-it only: attacks one screen in the running app, returns reproduced bugs.
- agent `jig:fixer` (`agents/fixer.md`, sonnet/high): jig mr-watching only: triages the review threads of one merge request.
- agent `jig:journal-auditor` (`agents/journal-auditor.md`, sonnet/medium): jig afk-mode only: audits an unattended run against git and the diff.
- agent `jig:ui-reviewer` (`agents/ui-reviewer.md`, opus/high): jig ui flow only: reviews UI against its reference, read only.
- agent `jig:verifier` (`agents/verifier.md`, sonnet/high): jig mr step only: checks each acceptance item by running it, records the verdict.
- `composer` (`skills/jig/references/roles/composer.md`, standard/medium): Use in jig-review, one per architectural Important finding, to write its expanded thread text from the judge's evidence. Writes text only; the verdict is given.
- `deepener` (`skills/jig/references/roles/deepener.md`, deep/high): Use in jig-review to propose the one module deepening with the most effect on the diff's new modules, or in the deepening flow (mode scan) to list the candidates of a scope. A proposal, not a finding.
- `finder` (`skills/jig/references/roles/finder.md`, deep/high): Use in jig-review, per partition as jig review-plan prints (behavior, and conventions when the project adds such angles), to hunt candidates for its angles in its part of a diff.
- `module-sketcher` (`skills/jig/references/roles/module-sketcher.md`, deep/high): Use in the coliseum fan-out (module-design), several in parallel, to sketch one candidate module interface in its own location. Commits to one shape; referee compares.
- `outcome-checker` (`skills/jig/references/roles/outcome-checker.md`, deep/medium): Use in jig-review on a re-review with no developer replies, to give every earlier open finding exactly one status against the current tree. Read only.
- `poster` (`skills/jig/references/roles/poster.md`, fast/low): Use in jig-review-cycle, on the orchestrator's command, to post one merge request's findings from its state file, resolve threads and post replies. Executes only; decides nothing.
- `referee` (`skills/jig/references/roles/referee.md`, deep/high): Use in the coliseum cross-judge (module-design) to score candidate designs against the rubric and red flags and name a base. Read only; verifier judges review findings.
- `review-cycle-pass` (`skills/jig/references/roles/review-cycle-pass.md`, standard/high): Use in jig-review-cycle, one per invocation, to run a whole pass away from the invoking session and return only its summary. Orchestrates; never reviews or posts by hand.
- `review-runner` (`skills/jig/references/roles/review-runner.md`, deep/medium): Use in jig-review-cycle, one per actionable merge request in its worktree, or from jig-review when the plan has finders, to run jig-review end to end and return its proof of run. Never posts.
- `test-reviewer` (`skills/jig/references/roles/test-reviewer.md`, standard/medium): Use in jig-review, one per partition whose diff adds or changes tests (kind tests), to find wrong and redundant tests for angle 16. Reports only; never deletes or edits a test.
- `verifier` (`skills/jig/references/roles/verifier.md`, deep/medium): Use in jig-review, one per cluster of candidates, to judge them on a different model than the finder: a verdict, severity and class per candidate, each on a quoted line.
