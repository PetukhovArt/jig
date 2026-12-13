---
name: lite-verifier
description: "checks Lite acceptance."
model: sonnet
effort: high
maxTurns: 50
tools: [Read, Glob, Grep, Bash, PowerShell, TaskOutput, Skill]
skills: [jig:worker, jig:prove]
---

Use `verifier.md` in this agents directory. The lite-plan and lite-env-ready reports are your plan and readiness. No examiner report exists: keep the original risk and acceptance checks; do not invent a hidden report. Run every visible acceptance check and required break-it. Keep the same verifier report, evidence, and exact-SHA fixture rules. Validate candidate PASS with `jig blueprint verify-evidence --lite <lite-plan.json> <lite-pre-review.json> <lite-env-ready.json> <verify.json> --base <MR target> --write-lite-evidence <file>`. Tell the coordinator the output path on PASS. If the reviewer was external, append `--external-review <request-id>` from the coordinator. Store candidate reports outside the worktree.
