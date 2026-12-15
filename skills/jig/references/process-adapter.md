# Process adapter

A team's review process differs per project: what signals "review me" (a label, a tracker status, a reviewer assignment), where a verdict is recorded, where the task text lives. `jig review-cycle` owns the mechanics and asks the **adapter** for everything process-specific. jig never names a label or a tracker status itself.

## Where it is configured

`.jig/config.jsonc` or, per reviewer, `.jig/config.local.jsonc`:

```jsonc
{ "reviewCycle": { "processAdapter": "tools/review-process.mjs" } }
```

A path relative to the project root (the main checkout), absolute, or `~/…`. `jig review-cycle <sub> --adapter <path>` overrides it for one call. The adapter runs with the main checkout as its working directory. jig starts `.mjs`, `.js` and `.cjs` with node (preferred: the same on every OS), `.sh` with bash, `.ps1` with PowerShell, anything else as the file itself. On Windows `.sh` runs under Git for Windows' `bash.exe`, never WSL's `System32\bash.exe`, which cannot see Windows paths (`JIG_BASH` overrides); print `repo_dir` with `git rev-parse --show-toplevel` (`C:/…`; a Git Bash path `/c/…` is converted).

**No adapter configured: the built-in default.** The queue is the forge's open merge requests where you are a reviewer (GitLab: `reviewer_id`; GitHub: review requested from you or reviewed by you), refs are `!<number>`, `rules` is `stale=on`, no spec, no base-check bullets, and `transition` records nothing. `jig review-cycle queue` says so on its first line, `WARNING built-in adapter: …`, and the cycle's summary repeats it: a pass on the wrong queue is caught before anything is posted, not at the verdict.

## Terms

- **ref**: the tracker's handle for one unit of work: `!<iid>` for a label-driven forge, a key such as `PROJ-37` for a tracker. A verdict is applied per ref.
- **refs**: a comma list. One merge request can serve several refs (`PROJ-37,PROJ-38`), and one ref can own merge requests in several repositories.

## Exit codes

`0` done · `2` usage error · `3` the environment could not answer (an API call failed): never a verdict, jig aborts the queue or blocks the merge request · `4` this ref is blocked, reason on stderr: the summary carries it, the cycle goes on.

**Fail, never answer empty.** An unreachable API reads exactly like an empty project; an adapter that prints nothing on a failed call turns "could not look" into "nothing to review". Exit 3 with `ERROR <reason>` on stderr instead.

## Ops

`queue` (`ROW` and `NOTE` lines), `rules <refs>` (`key=value` lines), `base-check` (`- ` bullet lines, maybe none), `spec <refs>` (one path, or nothing), `transition <ref> returned|ready|none` (lines for the summary; called by `jig review-cycle verdict`).

The author side, for your own merge requests (`jig mr status`, `jig mr handback`), is optional: an adapter without it exits 2 on these ops and jig reports it as not configured.

- `author-queue` (`ROW` and `NOTE` lines, as `queue`): the merge requests the team returned to you as their author. `returned` stays the reviewer's transition target.
- `handback <ref>` (lines for the reply): you send the ref for review or re-review the team's way: a tracker status, a label, a reviewer. `transition <ref> ready` stays the reviewer saying nothing is left to fix. jig passes the refs of the request's `author-queue` row; a request that no row lists comes as `!<iid>`, and the adapter hands back the tracker refs that request names, or prints that it names none. `!<iid>` is never a failure.
- An adapter with `handback` answers `author-queue` too: without it every ref jig has is `!<iid>`, and `jig mr status` cannot tell a returned request from one waiting on its reviewer.

Rows are tab-separated:

```
ROW   <refs>  <repo_dir>  <iid>  <source_branch>  <draft>  <APPROVED|pending>  <web_url>
NOTE  <refs>  <text>
```

- `queue` lists only **triggered** work: the adapter applies its trigger itself. `draft` is `true` or `false`. `APPROVED` means **anyone** approved, not only you: an approved merge request is skipped and its marker cleared. `repo_dir` is the absolute path of a local clone; every per-merge-request call runs there, so one adapter can serve several repositories.
- A `NOTE` is a fact the cycle cannot act on (a ref with no merge request, a ref parked on a human, a merge request with no local clone). The summary prints it verbatim: nothing in the queue disappears silently.
- `rules` keys: `stale=on|off`: whether the stale re-review rule applies to these refs. `off` when the trigger itself means "the developer answered" (a status the developer sets after fixing), so a triggered merge request is never stale. Absent means `off`.
- `spec` prints the path of a file with the task's spec, by the one definition in `skills/jig-review/steps/01-prepare.md` ("Spec"): the task's tracker text with its subtasks and comments, or a spec or PRD document the task links; never a document that only describes the code the task touches. Nothing: the review reads the tasks the merge request names itself, by the same definition.
- `transition` targets: `returned` (the ref goes back to its developer), `ready` (nothing left to fix; the ref waits on a human's approval: approval itself is never an adapter op), `none` (the cycle saw an approval and clears its own marker). jig calls it once per ref, as the last step of a cycle.
