---
name: factory
description: "drive a ticket through the factory blueprint in one coordinator session via role subagents."
---
# factory

**One session owns the ticket. Delegate every stage to its role subagent; never spawn extra top-level sessions.**

Skills: worker.

1. Read `<root>/blueprints/factory.json` and the ticket. Keep one ticket state in this session: current `state`, `decisions` (append-only decision log), stage reports, `answers`, `rounds` per exit, and the ticket's `worktree` and branch once created.
2. When `state` is a `work` state, find its stage in `blueprints/factory.json` and build the brief strictly from the stage's `inputs` (never pass a stage report to a role outside its `readers`: hidden scenarios from `examine` go only to `verify` and never to `implement`).
3. Invoke the stage's `role` (`jig:<role>`, or `<role>` on hosts whose plugin subagents omit the prefix; on hosts without plugin agents, spawn a subagent with `Read <root>/agents/<role>.md and <root>/skills/worker/SKILL.md and follow them.` on the tier from `jig tiers`).
   On hosts with inherited tools (including Codex), choose a subagent that can use the role's `tools` in the assigned worktree. Give it only the stage brief in a fresh context. If access is missing, follow the blocked exit. Never create a more privileged replacement.
4. Validate the subagent's report against the stage's `report` schema (`jig blueprint report <role>` when the host has no `SubagentStop` hook). If invalid, send the validation errors back to that subagent once and re-check.
5. Append the report's `decisions` to the ticket's decision log and evaluate `exits` in order:
   - `to`: move to that state (respecting `rounds`; past the cap, ask the owner instead).
   - `ask`: present the report's `summary` and `questions` to the owner in this same session and wait; resume this same session with the owner's answer in `answers` and rerun the stage.
   - `post`: post the named report field on the ticket before moving.
6. When `state` is a `human` gate (`split-review`, `plan-review`, `review`, `merge`), check `when` first (if set and it does not hold, move straight to `approve`), then `skip` (when policy allows). Otherwise show the reports named in `shows` to the owner in this same session and wait for approve/reject; move to `approve` or `reject` (saving feedback in `answers`).
7. Before entering `review`, push the branch and open the merge request with `jig pre-mr --json` evidence (the implementer never pushes or opens one). Stop when `state` reaches an `end` state (`done`, `answered`, `split-done`, `closed`).

Reply: ticket state reached, stages run with subagent verdicts, decisions recorded, MR link (if any), and any remaining owner action.
