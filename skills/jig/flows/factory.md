---
name: factory
description: "drive a ticket through the factory blueprint in one coordinator session via role subagents."
---
# factory

**One session owns the ticket. Delegate every stage to its role subagent; never spawn extra top-level sessions.**

Skills: worker.

1. Read `<root>/blueprints/factory.json` and the ticket. Keep one ticket state in this session: current `state`, `decisions` (append-only decision log), stage reports, `answers`, `rounds` per exit, and the ticket's `worktree` and branch once created. In a Berth session, run `jig review-handoff select --berth --project <configured Berth project>`, and save the selected reviewer for the run; if selection cannot be read, report blocked rather than choosing a different reviewer.
2. When `state` is a `work` state, find its stage in `blueprints/factory.json` and build the brief strictly from the stage's `inputs` (never pass a stage report to a role outside its `readers`: hidden scenarios from `examine` go only to `verify` and never to `implement`). Classify runtime behavior before verification so break-it can reuse the prepared fixture. Record it with jig pre-mr behavior changed|none, independently from visual scope.
3. Invoke the stage's `role` (`jig:<role>`, or `<role>` on hosts whose plugin subagents omit the prefix; on hosts without plugin agents, spawn a subagent with `Read <root>/agents/<role>.md and <root>/skills/worker/SKILL.md and follow them.` on the tier from `jig tiers`).
   On hosts with inherited tools (including Codex), choose a subagent that can use the role's `tools` in the assigned worktree. Give it only the stage brief in a fresh context. If access is missing, follow the blocked exit. Never create a more privileged replacement.
   For `pre-review` assigned to an external reviewer, do not spawn the CLI reviewer. In the clean candidate worktree, use `jig review-handoff request <BERTH_AGENT_ID> <base ref> --berth`, using the actual coordinator session id from the environment. Save the returned id and wait on `jig review-handoff wait <id> --berth`. Pending/running is not a verdict; a timeout stops at `pre-review`, keeping the id for resume rather than asking the owner to copy a report or switching reviewer. Blocked/stale results cannot advance. Treat only the validated completed `report` as the stage result; `act-on` still returns to implement. Never attach hidden `examine` material to an external request. Request a new review after the candidate SHA changes.
4. Validate the subagent's report against the stage's `report` schema (`jig blueprint report <role>` when the host has no `SubagentStop` hook). If invalid, send the validation errors back to that subagent once and re-check.
5. Append the report's `decisions` to the ticket's decision log and evaluate `exits` in order:
   - `to`: move to that state (respecting `rounds`; past the cap, ask the owner instead).
   - `ask`: present the report's `summary` and `questions` to the owner in this same session and wait; resume this same session with the owner's answer in `answers` and rerun the stage.
   - `post`: post the named report field on the ticket before moving.
6. When `state` is a `human` gate (`split-review`, `plan-review`, `review`, `merge`), check `when` first (if set and it does not hold, move straight to `approve`), then `skip` (when policy allows). Otherwise show the reports named in `shows` to the owner in this same session and wait for approve/reject; move to `approve` or `reject` (saving feedback in `answers`).
7. Before entering `review`:
   - Confirm the verifier recorded fresh behavior evidence; it must exercise the live fixture before releasing it.
   - Write the plan, examiner, env-ready and verify JSON blocks outside the worktree and run `jig blueprint verify-evidence <plan.json> <examine.json> <env-ready.json> <verify.json>` in the clean reviewed checkout. A nonzero exit blocks delivery; route it to the owner or back to verification, never swap in a mock for a real stand.
   - Only then push the branch and open the merge request with `jig pre-mr --factory --json` evidence (the implementer never pushes or opens one). If an external reviewer reviewed the candidate, pass `--external-review <id>` and require `ready: true`. Verify required CI for the exact submitted commit before requesting review. Stop at an end state (`done`, `answered`, `split-done`, `closed`).

The external reviewer uses `--berth --coordinator <id>` with `list`, `claim`,
`status`, and `complete` on the same authorized worktree. This reads the
coordinator's pinned key, not the current Router settings. The report
must still be signed by the connected reviewer.

Reply: ticket state reached, stages run with subagent verdicts, decisions recorded, MR link (if any), and any remaining owner action.
