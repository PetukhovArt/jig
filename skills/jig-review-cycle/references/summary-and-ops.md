# Summary, thread operations and requirements

## 4. Summary

One line per merge request that ran a review; skipped ones collapse into one count line.

```
WARNING built-in adapter: gitlab reviewer queue, no tracker spec, verdicts not recorded; …
focus: <first line of the focus note>
[!142](https://…/merge_requests/142) | returned
[!145](https://…/merge_requests/145) | need approval
[!147](https://…/merge_requests/147) | resolved 3 + returned · unverified 1
[!150](https://…/merge_requests/150) | blocked | tally accounts for 1 of 3 standing findings
cost: !142 $11.40 · $7.70/1k lines · $2.20/thread; !147 re-review $9.80
skipped: 7 (approved 1, draft 1, unchanged 2, stale 3)

tracker:
  PROJ-37 → Rework
  PROJ-85: no open merge request, check by hand

spec mismatches (not posted, your call):
  !151 · PROJ-37 · <finding summary>

outside the diff (in the FYI note; a tech-debt issue?):
  !142 · <file> · <finding summary>
```

- **Link**: a markdown link with the text `!<iid>` (rows from several repositories: `<repo>!<iid>`) and the merge request's `web_url` as the target.
- **Status**: `returned` · `need approval` (clean, recommended to the human) · `resolved N` / `resolved N + returned` · `blocked | <reason>`; append `· unverified N` whenever the tally has any, and `· dispute: needs a human` when the engine left one.
- **cost**: from `review cost --record`, one entry per reviewed merge request; omit when the agent keeps no transcripts.
- **skipped**: the `skipped:` line `queue` printed, then `· returned without review: <links>` for the skipped merge requests whose `outcome=` was `returned`: the pass moved their ref with nothing posted. Omit when nothing was skipped.
- **tracker**: every `verdict` line and every `NOTE` from `queue`, verbatim. Omit when empty.
- **WARNING**: the `WARNING` line `queue` printed, verbatim and first. Without it a pass on the built-in queue reads as a pass on the team's.
- **focus**: printed whenever the focus file exists: without it a narrowed pass reads as a full one.
- Nothing processed: one line, `nothing to review: skipped N (…)`, after the `WARNING` line when there is one.

**Language**: the summary and every text you write on the forge follow jig-review's comment language rule (`review.language` of `.jig/review.jsonc`, otherwise the language of the merge request and its threads); the headings above are written in that language too.

## Withdraw a finding

A posted finding the user takes back, from the merge request's repository:

```bash
node "<root>/bin/jig.mjs" review-cycle withdraw <iid> <discussion_id>…
```

Per thread: `DELETED <id> <notes>` (every non-system note was yours, all deleted), `REFUSED <id> <reason>` (someone replied: a human decides), `MISSING <id>`. Findings of deleted or missing threads become `no_change_needed` without a `discussion_id`, after a backup of the state; the next run neither reposts nor rechecks them. A withdrawal is a hand edit: no transition. GitLab only for now; on GitHub it exits 3 saying so.

## Merge duplicate threads

Two or more of your threads on one merge request say the same thing. Keep one, and write the reply each duplicate gets (in the comment language, pointing to the kept thread) to a file first:

```bash
node "<root>/bin/jig.mjs" review-cycle merge <iid> <keep_discussion_id> <duplicate_discussion_id>… --note <file>
```

Per duplicate: `MERGED <id> → <keep>` (the note was posted in it and the thread resolved; a developer's reply in it stays readable there), `REFUSED <id> opened by <author>, not by you` (a thread belongs to whoever opened it), `MISSING <id>`. Findings of merged threads become `no_change_needed` and keep their `discussion_id`, after a backup of the state; the kept finding is untouched. Never merge by editing the state or the notes by hand: a status outside the schema blocks the merge request on the next pass. A merge is a hand edit: no transition. GitLab only for now.

## Comment bodies

Findings and replies arrive final from jig-review (`<root>/skills/jig-review/steps/07-comments.md` is the rule). Text you write yourself (rare: a resolve note) follows the same rules and language, never mentions CI, pipelines, linters, AI or tools, and goes through a payload file like every body.

## Requirements

`git` and `node` on `PATH`; the forge CLI of the repository, authenticated (`glab` for GitLab, `gh` for GitHub: `jig review-cycle` picks by the `origin` remote, `reviewCycle.forge` in `.jig/config.jsonc` overrides). GitHub support covers the queue, the filter and the unresolved count; withdrawing and merging are GitLab only.
