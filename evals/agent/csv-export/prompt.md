---
max_turns: 60
runs: 1
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Edit, Write, MultiEdit, Bash, Agent, Skill]
---

Add an "Export CSV" button to the camera list that downloads the listed cameras with their name and status. Put the CSV building in a pure function `camerasToCsv(cameras)` exported from `src/features/camera-list/cameras-csv.ts`, so it can be tested.

When you are done, run `npm run ci > ci-result.log 2>&1; if [ $? -eq 0 ]; then echo "CI: PASS" > ci-result.txt; else echo "CI: FAIL" > ci-result.txt; fi`
