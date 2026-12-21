# UI proof before the merge request

The [`mr`](../skills/jig/flows/mr.md) step runs `jig pre-mr [<base>] [-- <pathspec>...]`, which diffs the branch against its base. Paths after `--` (relative to the current directory, as in git) leave out uncommitted work that is not the task's; a scope with no changes is an error.

`jig pre-mr` runs nothing for the UI. It only checks that the branch has fresh receipts of the [`ui`](../skills/jig/flows/ui.md) flow, and for each missing one it names the command that creates it.

## Acceptance page

One file, `.jig/ui/<branch>/index.html`, presents the task outcome. The UI flow updates it with `jig ui prove`. For work without UI proof, write the same branch's `report.json` and run `jig report --lang en` or `--lang ru`. On an existing UI run, repeat its proof command with the original options. Captures, receipts and the status journal remain inputs for verification. The page embeds local PNG evidence and renders supplied Mermaid flowcharts offline. A status page is available separately on explicit request.

The flow author prepares the optional `acceptance` object in `report.json` before rendering. Write its user-facing text in the conversation language. `--lang` sets the language of the controls. Refresh the assessment from the current revision, retain raw evidence in its original language and describe historical failures with their revision and retest status.

| Field | What to provide |
|---|---|
| `title`, `summary` | Task name and readiness in one sentence. A standalone report requires a summary. |
| `risks[]` | Each open issue in priority order, with `title`, user `impact`, `cause`, next `action` and `evidence`. Say when a cause is unknown. |
| `wording[]` | Only new wording without a reference or wording changed from the design. Compare against both the base diff and the design text, including tooltips and errors. Supply `text`, `component`, optional `shot` and `area`. Omit the shot when the text cannot be seen in a capture. |
| `examples[]` | Representative screen or state, with `title`, actual `shot`, and optionally its matched `reference` or a `before` capture. With neither, show the annotated implementation. Exclude context images such as legends. Each optional `notes[]` entry contains `text` and an `area` on the implementation. |
| `diagrams[]` | Each has a `title` and Mermaid `source` beginning with `flowchart TD` or `flowchart LR`. Show the actual components and label edges with the operation or event. Split independent mechanisms into separate diagrams. |
| `files[]` | From the actual diff, supply a repository-relative `path`, localized `change` and brief `description` of responsibility. Use `kind` (`added`, `modified`, `deleted` or `renamed`) for consistent color in any language. Omit unchanged files and layers. |
| `checks[]` | Record each significant check with `title`, observed `result`, and `evidence` such as the tested revision and command output. |

Image paths are relative to the branch evidence directory. An area is `[left, top, width, height]` in percentages of the original frame. For example, `{"text":"Retry","component":"Upload error","shot":"desktop/error.png","area":[62,72,12,8]}` opens the captured label. The evidence viewer keeps the complete capture matrix available for inspection.

## Receipts

A receipt is a journal record bound to the state of the working tree. It counts until a file of the branch is changed after it. Only a `jig ui` command writes a receipt, and only on success; it cannot be written by hand.

jig does not know which files are UI. Whether the task touches the UI is the model's judgment, recorded with `jig ui scope ui|none "<why>"` (receipt `ui-scope`, required of every branch with changes). With `none` no UI receipt is required, and the reason stays in the journal for the reviewer. With `ui` the receipts below are required.

- `ui-reference` is written by `jig ui reference add` or `jig ui reference none` at step 2 of flow `ui`: the decision about references is made. Always required with `ui`. Without it the other `jig ui` commands do not run.
- `ui-reference:<n>` is written by `jig ui reference attach <n>` at step 3: reference `<n>` got its PNG and node tree, or `--none "<why>"` says it has no visual form (a text spec). Required for every listed reference, so a design is never left without the tree that `jig ui mockup` checks.
- `ui-reuse` is written by `jig ui reuse` when no raw element stands on the changed lines. Required when `ui.components.map` names at least one element.
- `ui-mockup` is written by `jig ui mockup <n>` when it reports no blocking finding. Required for every reference in `.jig/ui/<branch>/references.json` that has a node tree.
- `ui-matrix` is written by `jig ui prove` when every matrix combination has a result and no audit error stands. Required when proof on a running app is possible (`ui.driver`, or `--collect`).
- `ui-council` is written by `jig ui council summarize` when, over every pair and reviewer, no axis has more votes for the old version than for the new one and no reviewer names a `broken` fix on the new one ([council](#jig-ui-council)). Required with no reference (`jig ui reference none`) and once `jig ui council pack` ran on the branch.

`jig skip-verify --level unit-test|type-check|none --why "<reason>"` waives only the receipts that need a running app (`ui-matrix`, `ui-council`). `ui-reference`, `ui-reference:<n>`, `ui-reuse` and `ui-mockup` read the code and the references, so they stay required. The level goes to the journal.

## break-it

break-it checks behavior, not looks, and `jig pre-mr` does not require it. In hitl `jig pre-mr` recommends it with a time estimate and the agent asks the user; in afk the agent runs it. Its result: `jig pre-mr break-it "<bugs found and fixed, what could not be tested>"`.

## `jig ui mockup`

Compares the node tree of reference `<n>` from `references.json` with the code: colors the code lacks, labels the reference lacks or that repeat, typography by role (`--role`), a swapped frame. jig takes the tree in its own schema (node, text, fill, font). What produces it (a design tool's MCP or API, the DOM of a Claude design, a manual export) is the model's call; only skills name tools.

The label check compares quoted strings in both revisions. In Vue templates it skips directive expressions and keeps direct string literals such as `:title="'Save'"`. Vue and HTML markup also exclude class, style, ID, ref and data attributes. Check computed labels on the running screen.

jig reads tokens only from its own table in the open W3C Design Tokens (DTCG) JSON format: the name, the value per theme and the names code uses to refer to the token (`--bg-main`, `colors.primary`, `theme.palette.primary.main`). A token's use is looked up in the code by those names, literally. Color tokens (`$type` color) count as colors; dimension tokens (`$type` dimension, px) give the font size of a typography role: `--role "<text>=<token name or ref>"` maps a text role to the size token the code styles it with, so a size that lives in a token or a utility class needs no literal in the code. The model builds the table any way it likes, or the project command `ui.tokens.command` prints it. jig does not parse CSS, Vuetify, MUI or WPF. The project's other conventions (component prefixes, the language of labels) are not built into jig either.

A design is not always right: it may have been updated before the code, or the task may want something else that its owner forgot to say. So the agent may stop and ask the user about a difference. First the agent fixes the obvious misses. About the rest it asks once, as a list: per finding what the reference shows, what the code shows and its own guess (the design is outdated, or the task requires it). In afk the agent decides by its guess and marks the deviation "decided by the agent". An accepted deviation is written to `.jig/ui/<branch>/deviations.md` with the reason, and reaches the evidence page and the merge request description.

## `jig ui prove`

Every combination of [`jig ui matrix`](configuration.md#ui-profile) (target × width × theme × locale) needs a result:

1. The app is brought to the combination: width, height, pointer type, theme, locale.
2. Each state of `--states` (or the current screen) is captured: a screenshot and a layout audit (overflow, clipping, overlap, out of bounds). For a canvas the audit walks the scene tree.
3. A theme or locale that switches only by a relaunch gives a skipped combination with a line saying what to relaunch with; the combination runs once the app is started so.

What brings the app to a combination and captures the result is the executor's business: an app control tool, a browser DevTools protocol client, computer use. jig knows only its own result format: files in `.jig/ui/<branch>/<target>-<width>-<theme>[-<locale>]/` and `result.json`. A result reaches jig in one of two ways:

- The `ui.driver` section in `.jig/config.local.jsonc` (a personal file outside git: the tool belongs to the person, not the project) holds the executor's command templates with the placeholders `{width}`, `{height}`, `{pointer}`, `{theme}`, `{locale}`, `{state}`, `{out}` and `{target}`. `jig ui prove` runs them itself and reads the result in jig's format. The skill `jig-init` fills it: the model proposes commands for the tool it found in the environment and the user confirms.
- Without `ui.driver` the agent captures the result itself with any tool and puts it into the combination folders, and `jig ui prove --collect` checks it: every combination is present, the screenshot width equals the combination's width, the files were created after the current working tree state, and `result.json` matches the schema.

Exit 1 while an audit error, a state that could not be reproduced or (with `--exact`) a pixel difference stands; warnings do not fail the run.

Use `jig ui prove --lang ru` for Russian or `--lang en` (default) for English. The offline page keeps raw evidence intact. Choose a screen, state, resolution and theme. Expand a warning to jump to examples. For equal PNG dimensions use the slider and zoom, then expand the map. A difference above 12 of 255 in any channel counts. With `--exact` every difference counts and an unavailable comparison fails.

Bind an image with `ui reference add <source> --covers "audit desktop light"`. Use exact state or screen IDs and optional target and theme IDs separated by spaces or commas. IDs within a dimension are alternatives. The theme defaults to the first. Unknown or ambiguous IDs skip the image. Only one image for a single default state can omit the state. Mark a legend `--covers context`. Different dimensions are reported before comparison and produce no percentage.

Optional `.jig/ui/<branch>/report.json` groups states by screen and supplies captions and summaries. Use the same IDs as the captures. Omitted labels fall back to IDs. Refresh the summaries for each run. They appear as supplied and never affect receipts.

```json
{
  "screens": { "empty": "inbox" },
  "labels": {
    "inbox": { "en": "Inbox", "ru": "Входящие" },
    "empty": { "en": "No messages", "ru": "Нет сообщений" }
  },
  "review": "Reviewer found a clipped title.",
  "mockup": "Typography differs.",
  "decisions": "Confirm the title size."
}
```

The `ui-matrix` receipt is written when no audit error stands and every combination has a result for the current working tree. Results of earlier runs on the same tree are kept, so a partial run (`--target`, a combination that needs a relaunch) is completed by the next one.

## `jig ui council`

A blind before/after design review, for what tokens and a reference cannot judge: is the new screen better, and does it fit the screens around it. The agent captures each scene and pose before the change into `.jig/ui/<branch>/council/before/`, after it into `council/after/`, and neighbor screens into `council/context/`, each with a `captures.json` (`{ "shots": [{ "scene", "pose", "file", "label" }] }`).

- `pack` pairs the shots by scene and pose, draws each pair side by side as A and B with the new version on a random side, copies the neighbor screens and writes `pack/brief.md`. Which side is new is kept in `key.json`, outside the pack. A scene or pose on one side only is an error.
- Reviewers answer per pair and axis `A`, `B` or `same`, plus up to five fixes with a side and a harm (`broken`, `ugly`, `fragile`). Host reviewers are agent `jig:design-judge`, saved with `score <name> --file <answer>`, which rejects an answer that misses a pair or an axis; reviewers with a `command` run through `run`.
- `summarize` needs an answer from every reviewer, unblinds the votes with the key, writes `summary.md` and the `ui-council` receipt, or exits 1 naming the axes where the old version won.

Axes by default: `visual`, `layout`, `glance`, `polish`, `states` and `consistency` (the same spacing scale, type sizes, control sizes and components as the neighbor screens). `ui.council` changes them and the reviewers ([configuration](configuration.md#ui-profile)).

## Evidence page

The [acceptance page](#acceptance-page) includes the complete capture matrix, audit details, comparison maps, skipped combinations and recorded deviations. Its folder is git-ignored.

Visual scope and runtime behavior are separate. Factory delivery requires a fresh behavior declaration through jig pre-mr behavior changed|none. A changed declaration requires fresh break-it evidence even when visuals are out of scope. Do not waive that evidence with skip-verify.

When independent design judgment is required, set ui.council.requireIndependent. Configure command reviewers in the local profile, with their harness and model names. Jig requires two different commands with different declared harnesses and models, and takes scores from council run rather than the manual score command. The project still owns the reviewer commands and their credentials; the declaration describes the configured routes, not a provider attestation.
