---
name: jig-task-status
description: "Keep a reviewable decision trail of a long or unattended run: one TSV row per decision, step or question, and an HTML page built from it on demand. Use for /jig-task-status, or when an unattended flow such as afk-mode reads this procedure."
disable-model-invocation: true
---

# jig task status

The trail is one append-only TSV journal per branch: `.jig/runs/<branch>/task-status.tsv`, kept out of git. A reviewer who stepped away reads it, or the page built from it, and follows the evidence.

CLI: `node "<root>/bin/jig.mjs" task-status <log|agent|plan|open|path>`. `<root>` is the plugin root: `${CLAUDE_PLUGIN_ROOT}` when the agent sets it, otherwise the directory two levels above this file.

- `task-status log <phase> <decision> [--why <text>] [--evidence <text>] [--result <text>]` appends one row. Quote each value. Columns: `ts`, `phase`, `decision`, `why`, `evidence`, `result`; the CLI turns tabs and line breaks into spaces and keeps backslashes, so a Windows path stays intact.
- `task-status plan "<step>" ["<step>" ...]` appends a `todo` step row for each title the run has no step row for yet.
- `task-status open [--lang en|ru] [--no-browser]` builds `task-status.html` next to the journal and opens it. It is a snapshot: run it again for newer rows.
- For each delegate, run `task-status agent start <id> "<responsibility>" [--parent <id>]` at spawn and `task-status agent stop <id>` on return in the coordinator's checkout. Use the host ID to join automatic hook events, otherwise a unique run-local ID. Pass `--model` and `--effort` on either event only for values the host reports as actual. Omit unknowns and requested defaults.
- `task-status path` prints the journal path; exit 1 when the branch has no journal yet.

## Procedure

1. Start. Run `task-status path`. When a journal exists, read its last rows: rows another run wrote since your last turn mean a new run begins. Log the first row of your run as `log start "<task title>" --why "<ts range of earlier rows this run did not write, or: new journal>" --evidence "<your agent or session id>"`. Use phase `start` for nothing else. A pickup, a replacement agent or a new chat is a new run; later turns of the same conversation are not.
2. Plan and steps. Right after `start`, declare the whole plan in one `plan` call: every step of the flow and, in a queue, every queue item (each merge request to open), so the counter `N / M steps done` has the full M. A step found later goes into another `plan` call. A planned step you drop gets `--result "skipped: <why>"` or `--result "superseded: <by what>"`: the page strikes it and leaves it out of M. Log each change of state: `log step "<step title>" --result active`, then `done` or `"blocked: <what it waits for>"`. Keep the title identical across rows: the page shows the latest row per title. A step an earlier run left todo, active or blocked stays on the page marked with that run until a row of the current run closes it.
3. Decisions. Log decision points and checkpoints, not every action: a fork chosen, a unit finished with its check result, a pivot or revert with its trigger, a blocker, a gate fixed, one row per iteration of a measuring loop. Phase is the phase or workstream name. `--why` is the reason in plain words. `--evidence` is a pointer, never a paragraph: commit SHA, `file:line`, an artifact or screenshot path, a link, an MR number. `--result` is the outcome: `kept`, `reverted`, `tests green`, `VERIFIED`, `NOT VERIFIED`, `INCONCLUSIVE`, `open`.
4. Questions in an unattended run. Log the question and go on with the default: `log question "<question>" --why "<the option you went with and why>" --result open`. When the user answers, log the same question text with `--result "answered: <answer>"` and follow the answer. The page lets the user answer an open question and copy all answers; the pasted text gives each question on its own line followed by `→ <answer>`. In an attended session ask in your reply instead.
5. Corrections. The journal is append-only: a wrong row gets a new row that supersedes it.
6. Audit before handing back. Walk the rows of your run against what happened (`git log`, the diff, your transcript): every row maps to a real decision, every evidence pointer resolves and shows what the row claims, and every fork or abandoned approach that shaped the work has a row. Fix gaps with new rows.
7. Report. Run `task-status open` in the session language as the last command of the run, and give the user the page path and the journal path once.

The journal stays local by default. When a reviewer needs the trail to trust the result, copy it into the merge request or commit it under a path the user names.
