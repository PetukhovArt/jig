# Issues

An issue moves through four states: filed, triaged, fixed on `main`, released. Labels show the state; `.github/labels.yml` defines them and the `Labels` workflow syncs them to GitHub.

## Filing

- One defect or one request per issue. Search open and closed issues first.
- The web form asks for what happened, what was expected, how to reproduce, the jig version or commit, the OS and the AI agent. Blank issues are off.
- From the command line or an agent, the body uses the form's headings, so every issue reads the same:

  ```sh
  gh issue create -R PetukhovArt/jig --label bug,needs-triage --title "<area>: <what jig did>" --body-file body.md
  ```

  `-R` names the repository: an agent often files from the project where jig ran, and without it `gh` files into that project.

  `body.md` has `### What happened`, `### Expected`, `### How to reproduce`, `### jig version or commit`, `### OS`, `### AI agent`.
- The title starts with the area, then the defect as observed: `check stop: eslint timeout on a 58-file diff ends in 'clean'`.
- Output is pasted as is, with private names, paths, merge request numbers and task keys replaced by placeholders. The repository is public.

## Triage

`needs-triage` comes off, and the issue gets one of:

| outcome | labels | action |
| --- | --- | --- |
| reproduced or accepted | `confirmed`, one `area: *`, `os: *` or `ai: *` when it shows only there | stays open |
| details missing | `needs-info` | a comment says what is missing |
| already reported | `duplicate` | `gh issue close <n> --duplicate-of <m>` |
| out of scope or not jig | `wontfix` or `invalid` | `gh issue comment <n>` with a one-line reason, then `gh issue close <n> --reason "not planned"`: on a closed issue, `close --comment` drops the comment and still exits 0 |

## Fixing

- A bug fix starts with a test that fails on the reported case.
- The commit subject stays conventional (`fix(stop): ...`); the body ends with `Fixes #<n>`, or `Refs #<n>` when the commit fixes only part of it. One issue may take several commits: only the last one says `Fixes`.
- The commit carries its changeset and its `docs/` update; the changeset text ends with `(#<n>)`, so the changelog links the issue.
- After the commit, the issue gets `fixed-on-main` and a comment naming the commits. Pushing `main` closes the issue; it is released with the next weekly release.

## Release

- The push to `main` closes every issue named by `Fixes #<n>`. The changesets action opens or updates the version pull request; a push releases nothing.
- Every Monday at 06:00 UTC the `Weekly release` workflow merges the open version pull request only when CI has passed on `main` and on the exact version PR commit, and the merge is a fast-forward. No version pull request means no release; unmet checks fail the workflow without releasing. `gh workflow run release-weekly.yml` starts the same workflow immediately and can release if those checks pass.
- When the version pull request is merged, the `Release` workflow tags the version, comments `Released in jig <version>` on every closed `fixed-on-main` issue and removes the label.
