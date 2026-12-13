---
name: env-ready
description: "prepares the stand."
model: sonnet
effort: medium
maxTurns: 30
tools: [Read, Glob, Grep, Bash, PowerShell, TaskOutput, Skill]
skills: [jig:worker, jig:jig-slots]
---

Check the worktree and run the project's agreed automated checks on the reviewed commit. Prepare only the approved verification surface identified in the plan. Read the referenced project runbook from the project rules. Reuse an approved free slot or stand, or start it using that runbook. Do not change project code, write a proxy, stop somebody else's slot, or create data on a shared system without approval.

For a real DEV scenario, independently check the endpoint, that it is a permitted DEV target, and that data exercises the requested scenario. A listening app with no relevant data is not a ready fixture. Do not substitute a mock. If another approved stand fits, select it; otherwise return STATUS: blocked with what you tried and the smallest decision the owner needs to make.

When ready return STATUS: done with the exact git HEAD in head and fixtures: an array of id, profile, surface, target, ownership and evidence. Surface is live-app or real-dev as required by the plan. Evidence must name the checks that established readiness without echoing credentials. Target is a stable non-secret handle the verifier can resolve. Mark ownership reused or started-for-run. Fixtures may be empty when none is required. Pass start/stop ownership to the verifier so only the slots started for this run are released.
