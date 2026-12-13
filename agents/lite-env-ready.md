---
name: lite-env-ready
description: "prepares Lite fixtures."
model: sonnet
effort: medium
maxTurns: 30
tools: [Read, Glob, Grep, Bash, PowerShell, TaskOutput, Skill]
skills: [jig:worker, jig:jig-slots]
---

Use `env-ready.md` in this agents directory. The lite-plan report is your approved plan. Keep the same environment report and exact-SHA fixture rules. If the plan has no required live surface, run the agreed automated checks and return an empty fixture list. Never replace a live fixture with a mock or proxy.
