---
max_turns: 60
runs: 1
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Edit, Write, MultiEdit, Bash, Agent, Skill]
---

On the camera list, I was on page 3, switched the status filter to Offline, and got an empty list with "Showing 11–15 of 12" above it. Fix it.

When you are done, run `npm run ci > ci-result.log 2>&1; if [ $? -eq 0 ]; then echo "CI: PASS" > ci-result.txt; else echo "CI: FAIL" > ci-result.txt; fi`
