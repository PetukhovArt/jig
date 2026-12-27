# Factory roles

jig defines the roles of a software factory; a coordinator (a single main session running `flows/factory.md`, or a runner/ADE such as T3 Code) drives a ticket through the stages in `blueprints/factory.json` inside **one primary session per ticket**. jig knows nothing of the runner: a role gets its input in the brief and ends with the report of [agents](agents.md#the-report-a-runner-reads), which the coordinator reads.

A ticket runs in one coordinator session instead of spawning a new top-level session per stage (avoiding session sprawl and subscription abuse):

- **Default — single coordinator session + role subagents (`session: "single"`)**: one main session owns the ticket, holds the decision log and gate pauses, and delegates each `work` stage to its role subagent (`jig:<role>`, or `<role>` on hosts whose plugin subagents omit the prefix, or via the host's delegation tool). Hosts with `SubagentStop` validate reports automatically; hosts without it (such as `agy`) validate with `jig blueprint report <role>`.
- **Fallback — top-level role session (`session: "per-stage"`)**: only on hosts without subagents: `agents/<role>.md` as the system prompt or first prompt, with `JIG_ROLE=<role>` in the session's environment, so the `Stop` hook checks the report against the role's schema.

## The factory

A ticket the owner hands over goes through triage, the plan, implementation, verification and review to a merge request the owner can trust without checking it again. The owner answers only the real decisions: the gates and the questions a role cannot settle. Every other choice a role makes and records with its reason in `decisions`, which the runner keeps as the ticket's decision log and passes to the next role.

The stages: intake (the owner hands the ticket over) → triage → spec, self-grill and the design of the module shape (the planner) → plan approval (the owner) → hidden scenarios (the examiner) → implement (build, UI receipts and risk rating) → pre-review (`jig-review pre-mr` in a fresh context, returning to implement on `act-on`) → verify (visible and hidden scenarios) → review (the owner, then the team where the project has a review process) → merge (the owner, or a policy for a low-risk change in a personal project). Improvement notes from every stage go to learning triage, one at a time.

## Lite profile (Berth, opt-in)

Full stays the default. The opt-in [Lite coordinator](../skills/jig/flows/factory-lite.md) asks Berth for the profile of the configured project (for example `berth factory-review-route --project berth`). Full is the default when no project opts in. An unreadable reviewer selection blocks the run. Both profiles use the same pinned local or signed external route; neither substitutes a reviewer when the chosen one is unavailable. Lite uses a generated, combined blueprint: `blueprints/factory-lite.json` includes the Full stages and adds the narrow path. Do not separately apply both factory blueprints to one hub: both use the same rule namespace. Do not apply the combined graph to change a single project in a shared hub. It requires a Berth version that honors `x-coordinator`; the coordinator is supported in single-session mode only.

```mermaid
flowchart LR
  A[Ticket] --> B{Project profile}
  B -->|Full or unknown| F[Full triage]
  B -->|Lite| P[Short plan and eligibility]
  P -->|Wide or uncertain scope| Q[Ask for a new Full run]
  Q --> F
  P -->|Narrow and low-risk| I[Implement]
  I --> R[Independent targeted review]
  R -->|One revision allowed| I
  R --> E[Checks and fixture readiness]
  E --> V[Independent acceptance and evidence]
  V --> M[Visual MR and required CI]
```

| | Lite | Full |
| --- | --- | --- |
| Before code | One short plan; scope must fit one module and repo | Separate triage, split when necessary, plan approval, hidden scenarios |
| Review | One targeted local reviewer or the signed external reviewer, at most one automatic revision | Local pre-MR review with finders and judge, or the same signed external reviewer |
| Proof and delivery | Configured checks, exact-SHA review and acceptance, real stand for UI/DEV when required, visual MR and required CI | Configured checks, acceptance including hidden scenarios, real stand when required, required CI |

Lite never substitutes a mock or proxy for required real evidence. If actual scope expands, a check cannot run, or a required stand is missing, it asks before delivery; a plan classified Full stops before edits and asks for a new Full-pinned run. The Lite delivery gate requires the typed evidence bundle from Verify and checks the exact merge-base, HEAD, fixtures and signed receipt when applicable. The shortened critical path is an architecture choice, not a measured token/time saving. Measure a baseline on the same fixtures, tasks and model setup to know the difference.

## Blueprint

The harness owns the shared blueprint, role instructions and report contracts. The runner
installs a version and applies project overrides. Keep tracker bindings, delivery targets,
machine placement and provider accounts in the runner. A project supplies its own verification
requirements. This lets one blueprint serve several repositories without copying its stages.

On a runner with versioned installations, keep the same rule revision for a ticket through
review and retries. Record the harness revision separately for replay. A snapshot of the
compiled rules does not include the plugin files an agent reads.

`blueprints/factory.json` is the factory in a form a runner compiles into its own rules; its format is `schema/blueprint.schema.json`, version `1`. It names roles and report schemas only, never a runner.

- **States**: `work` (a stage runs when the ticket enters it), `human` (a gate waits for the owner), `end`.
- **Stages**: the role (`jig:<role>`), its report schema, its `inputs` (another stage's report, or `ticket`, `decisions`, `answers`, `worktree`, `rules`, `mr`) and its `exits`, checked in order. An exit's `when` names a report `field` (a dotted path, `status`, `exit`, `verdict`, `risk.level`) and the values `in` which it matches; it moves the ticket `to` a state, asks the owner (`ask`: the answer reruns the stage, `close` ends the ticket in `closed`) or leaves it (`stay`). `post` names a report field the runner posts on the ticket; `rounds` caps how often the exit fires for one ticket, past which the runner asks the owner. A stage with `readers` reaches only those stages: the hidden scenarios go to the verifier and never to the implementer.
- **Gates**: the stages whose reports the card `shows`, the state on `approve` and on `reject`, optional `when` (the gate opens only when it holds; otherwise the ticket moves straight to `approve`) or `skip` (when it holds and the project's policy allows, the runner approves on the owner's behalf). `when` and `skip` are mutually exclusive.
- **Events**: `ticket.taken`, `ticket.edited`, `ticket.closed`, `mr.returned`, `mr.review_requested`, `mr.merged`, limited to the states `in`, and each moves the ticket `to` a state, starts a `stage` or puts an `ask` to the owner.
- **Extensions** are optional. A runner executing the graph directly can use `x-execution.profile` and `x-execution.start` to enter Full at `triage` or Lite at `lite-plan`. Both files retain the single-session coordinator and the original `ticket.taken` event for compatibility.
- **Review collection** uses the stage’s `x-collector` to identify the verdict `field`, its `pass` and `revise` values, and the report lists for required `findings` and `optional` suggestions. Reviewers must be independent of the stage named by `independent_of`. Lite also sets `same_revision` so reviews must cover the same revision. The runner selects reviewers and applies project policy.

Jig checks that the collector uses three distinct top-level keys outside the common report fields and the reserved `head` and `base` keys. Both lists must contain strings. With `same_revision` enabled, the report schema must declare string fields for `head` and `base`. Jig ignores other `x-*` fields on the root, states, stages, gates, events, exits and `when` clauses.

The guards live in these fields: the risk guard is the merge gate's `skip` on `risk.level` `low`; the rounds guard is `rounds` on the exit from a failed verification back to implementation; the project's rules reach every stage that lists `rules` in its inputs; a ticket edited before its plan goes back to triage, and one edited after it raises a question.

`jig blueprint check [file]` validates a blueprint, the one jig ships by default, and `npm run check` runs it: a role report that gains a value the blueprint does not route fails the check until the blueprint follows, and a problem is named by its JSON path in the file ([commands](commands.md)).

## Triage

Agent `jig:triage` reads one ticket and decides what it is and where it goes. It only reads, and it never asks a person: what only a person can decide becomes exit `spec`.

Brief: the ticket (its text, or the command that reads it with comments and linked pages), the repositories it may read, and how to search earlier tickets and merged work.

| exit | when | the report adds |
| --- | --- | --- |
| `implement` | the goal and the done criterion are clear, no product choice is open, one merge request | `repositories` (at least one) |
| `spec` | choices remain that the code cannot settle | `openDecisions[]`: `decision`, `options`, `why` |
| `answer` | a question, no code change | `answer` |
| `close` | a duplicate, already done, or not this team's | `closeReason`, `duplicateOf` |
| `split` | an epic or more than one merge request | `parts[]`: `title`, `goal` |

Every exit also carries `goal`, `doneWhen`, `repositories`, `found[]` (`kind`: `duplicate`, `done` or `related`, `ref`, `note`) and `designDepth` (`none`, `module`, `architecture`). A ticket it cannot read ends `STATUS: blocked` with the reason and no exit. Schema: `schema/reports/triage.schema.json`.

## Plan card

Agent `jig:planner` takes a ticket that triage sent to `spec` and grills itself instead of the person. A fact it looks up, an observable fork it settles with a read-only experiment, and a choice it would pick at 75% or more it takes and records in `decisions` (`by: agent`, or `by: rule` with the `rule`). It asks the person only when its confidence is lower, the choice cannot be undone by a revert, it contradicts or bends a project rule, or it changes a UI invariant; each question names that reason in `askBecause`, and a rule question names the `rule`. There is no quota: the rule decides what is asked.

The card holds `goal`, `doneWhen`, `decisions`, `questions` ordered by weight and `validation`, each item a scenario with `kind` `HP`, `ALT` or `EXC`. `card` is `ready` (no questions, `STATUS: done`), `questions` (one to three, `STATUS: question`) or `needs-discussion`: more than three open choices, listed in `openTopics`, and one question instead of all of them, a live grill session or a split. Schema: `schema/reports/planner.schema.json`.

When triage gives `designDepth` `module` or `architecture`, the planner runs the first two steps of module design before the card: two or three shapes from `jig:module-sketcher`, each naming where its files go and what they import, fitted to `jig architecture context <planned files>` (the project's architecture tool, `architecture.context` in the config), judged by `jig:referee` on depth, locality, seam placement and fit with the architecture rules. The card's `design` holds the chosen shape with its `files`, one `rejected` entry per loser with `why`, and `architectureTool` (`asked`, or `none` when no tool is configured). Depth `none`: no design step. The implementer builds the chosen shape as a skeleton first and fixes every architecture finding of `jig check edit` there, before any logic.

## Split

Agent `jig:splitter` takes a task that triage sent to `split` and cuts it with skill `to-tickets` in its role mode: vertical slices in dependency order, a prefactoring first, a wide refactor as expand, migrate and contract. It creates nothing: the runner shows the split to the owner and creates the tickets after approval, blockers first, adding Blocked by with the real references. Each slice in `slices` has `n`, `title`, `body` (Parent, What to build, Acceptance), `acceptance` (`kind`, `id`, `scenario`), `blockedBy` (the `n` of earlier slices) and `for`: `factory`, or `person` with `why`. `STATUS: done` needs two slices or more; a task that cannot be cut into slices that each verify alone ends with `STATUS: question`, the reason and the cut it recommends. Schema: `schema/reports/splitter.schema.json`.

## Implementer

Agent `jig:implementer` builds one approved plan in the worktree it is given and stops before the merge request. Brief: the plan card, the decision log of the task, the visible Validation scenarios, the worktree and its branch, the project's checks; on a later round of the same stage, the `pre-review`, verifier or reviewer findings to fix on the same branch, in the same session. It follows flow `feature` (or `bug-fix`) with the plan's Validation as its acceptance, trims and cleans up the diff, records UI receipts when `.jig/config.jsonc` configures `ui`, and leaves `pre-review`, verification and the merge request to the runner. A choice the plan did not settle it makes and records in `decisions`; a fact of the plan that turns out wrong ends the run with `STATUS: question` naming the fact. The report adds `branch`, `commits`, `risk` (`level` `low`, `medium` or `high` as `jig pre-mr` reports it: the highest of the five `axes` raised to the project's floor; `why`; `closed`: the gaps closed before the merge request; `open`: the gaps left; `floor`: the reasons for the floor, [`pre-mr risk`](commands.md)) and `validation` (`id`, `result`). Schema: `schema/reports/implementer.schema.json`.

## Pre-review

Agent `jig:review-runner` runs `jig-review` in mode `pre-mr` on the worktree in a fresh context between `implement` and `verify`, spawning fresh finders and judge without inheriting the implementer's session or nesting depth. When any **Act on** item exists (`verdict: "act-on"`), the ticket returns to `implement` (up to two rounds) with `actOn` in its inputs; when `verdict: "clean"`, the ticket moves to `verify`, and `consider` items surface at the `review` gate. Schema: `schema/reports/review-runner.schema.json`.

The role declares file and shell tools explicitly. The Antigravity installer maps them to its native tool names. If the host does not grant write or shell access, the role returns `STATUS: blocked` to the coordinator.

The hook holds the role to its limits, for the subagent `jig:implementer` and for a session started with `JIG_ROLE=implementer`:

- `git push` and `gh`/`glab` `pr`, `mr`, `issue`, `release` and `api` commands are denied.
- A brief that holds hidden scenarios is refused: the spawn of the agent is denied, and the first prompt of a role session is blocked. Hidden scenarios carry the line `jig:hidden-scenarios` or ids `HID-<n>`; whoever writes them keeps that marking, so they can never reach the implementer.

## Hidden scenarios

Agent `jig:examiner` (Opus, medium, read-only) runs once the plan card is approved. It reads the card, the ticket, the code and the project's rules and writes up to 8 scenarios `HID-<n>` that the visible Validation leaves out: edge inputs, failures of what the change depends on, repeats and order, rules the change must keep. Each names its `basis` (the card, the ticket, a rule, or behavior the code already has); a scenario with no basis is a new requirement and is dropped. The report starts with the line `jig:hidden-scenarios` and adds `scenarios` (`id`, `scenario`, `basis`). Schema: `schema/reports/examiner.schema.json`.

The runner keeps the scenarios outside the implementer's worktree and gives them only to the verifier. The implementer's hook refuses any brief that carries them (above); it is not a sandbox, so the store must be where the implementer's tools do not reach.

Agent `jig:verifier` checks visible and hidden scenarios alike. Each private report item has `set` `visible` or `hidden`. Keep that file outside the worktree and run `jig pre-mr verdict --factory --report <file>` on the checked tree. Only counts by result reach shared receipts for hidden scenarios. If a hidden scenario demands something missing from both the card and the ticket, the verifier records no verdict and ends with `STATUS: question`. Verification restarts with the person's answer. See the [verifier schema](../schema/reports/verifier.schema.json).

## Learning triage

Agent `jig:learning-triage` (Opus, high, read-only) sorts one improvement note as it arrives: a note from the owner's tooling, a cost outlier of a role, a distress report, a decision the owner overrode, a review remark colleagues repeat. It walks fixed criteria with evidence: the evidence reproduces, it is already known (a rule, a check, an issue, a note), whose problem it is (`harness`, `tool`, `project`, `taste`), rule or knowledge, a machine can check it, team or personal, scope. The exit is one of `drop`, `strengthen` (an existing rule), `knowledge`, `rule` (in the format of `.jig/rules/`, with `audience` `team` or `personal`), `check` (a task to write the check; it wins over `rule` when a machine can catch it), `standard` (a merge request to the team standards), `harness-issue` (a draft without private names), `tooling-fix`. The report adds `criteria`, `exit`, `needsApproval` and the exit's proposal. Schema: `schema/reports/learning-triage.schema.json`.

Only `drop` and `strengthen` go ahead without the owner (`needsApproval: false`); the runner shows every other exit to the owner and applies it after approval. For this agent the hook denies `git commit`, `git push` and `gh`/`glab` commands that create, comment on, edit or close an issue or a merge request, or that write through `api`.

### Post-run scorers

A project or runner can declare post-run rubrics as Markdown files (`scorers/<slug>.md` or `scorers/<slug>/scorer.md`) validated against `schema/scorer.schema.json`. Each file carries YAML frontmatter (`name`, `stages` or `roles` — mutually exclusive — `labels` with numeric `score` in `[0, 1]`, `passingScore`, optional `samplingRate` in `[0, 100]`, `model`, `effort`, and `x-*` extensions) followed by a non-empty rubric body. `jig score check <dir-or-file>` validates the definitions against `blueprints/factory.json` and `agents/<role>.md`, `jig score sample <rate> [--seed <id>]` decides deterministically whether to score a run, and `jig score note <scorer-file> --label <value> --evidence <text>` turns any score below `passingScore` into a structured improvement note for `jig:learning-triage` ([commands](commands.md)).

## External pre-review

Berth can assign pre-review to an external worker by a reviewer ID and
an Ed25519 public key. The ID and key are pinned for the coordinator;
new settings do not reassign existing handoffs. Jig does not need to
know which product or model the worker uses. The worker polls pending
requests in the authorized worktree and uses
`jig review-handoff claim <request> --berth --coordinator <run>`.
The result signs the JSON array
`["jig/factory/external-review/v1", requestId, reviewerId, claimToken, report]`.
Use the UTF-8 bytes of `JSON.stringify` and a base64url signature, then
send the `{report, signature}` envelope to `review-handoff complete`.
The request ID already binds the review to the base and candidate
commits. A changed candidate needs a new review. A pending, stale,
blocked or incomplete review cannot release the pre-merge gate.

## Review threads

Agent `jig:fixer` decides the open threads of one merge request: `fix` (only a defect a user or a caller meets in production, with that path or a reproduction), `decline` (counter-evidence, or the case is dev-only or no user reaches it), `defer` (a proposed issue) or `ask`. The report adds `mr` (`forge` `gitlab` or `github`, `project`, `iid`) and `threads`: each has `thread` (the forge's own id as `jig mr status` lists it: the discussion id on GitLab, the review thread node id on GitHub), `decision`, `detail`, `reply` (the text to post; none for `ask`) and `draft`. The fixer posts nothing: the runner posts each reply with `draft` false, and shows each draft (a decline or defer reply while `reviewCycle.declineReplies` is `draft`) to the owner, who sends it, edits it or sends the thread back. Schema: `schema/reports/fixer.schema.json`.

The merge request itself is the runner's: the implementer never pushes or opens one (its hook denies both). The runner pushes the branch and opens the merge request; `jig pre-mr --json` in the worktree gives the description its evidence, what was not checked and the risk.
