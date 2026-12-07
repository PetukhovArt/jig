# Factory roles

jig defines the roles of a software factory; a runner (an ADE, CI, a script) starts them and moves a ticket between stages. jig knows nothing of the runner: a role gets its input in the brief and ends with the report of [agents](agents.md#the-report-a-runner-reads), which the runner reads.

A runner starts a role in one of two ways:

- **As a subagent** of a host with plugin agents: agent type `jig:<role>`.
- **As a top-level session**: the role file `agents/<role>.md` as the system prompt or the first prompt, with `JIG_ROLE=<role>` in the session's environment, so the end-of-turn hook checks the report against the role's schema.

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

Agent `jig:implementer` builds one approved plan in the worktree it is given and stops before the merge request. Brief: the plan card, the decision log of the task, the visible Validation scenarios, the worktree and its branch, the project's checks; on a later round of the same stage, the findings to fix on the same branch, in the same session. It follows flow `feature` (or `bug-fix`) with the plan's Validation as its acceptance, runs the `pre-mr` review and the cleanup of the `mr` step, and leaves the merge request to the runner. A choice the plan did not settle it makes and records in `decisions`; a fact of the plan that turns out wrong ends the run with `STATUS: question` naming the fact. The report adds `branch`, `commits`, `risk` (`level` `low`, `medium` or `high` as `jig pre-mr` reports it: the highest of the five `axes` raised to the project's floor; `why`; `closed`: the gaps closed before the merge request; `open`: the gaps left; `floor`: the reasons for the floor, [`pre-mr risk`](commands.md)) and `validation` (`id`, `result`). Schema: `schema/reports/implementer.schema.json`.

The hook holds the role to its limits, for the subagent `jig:implementer` and for a session started with `JIG_ROLE=implementer`:

- `git push` and `gh`/`glab` `pr`, `mr`, `issue`, `release` and `api` commands are denied.
- A brief that holds hidden scenarios is refused: the spawn of the agent is denied, and the first prompt of a role session is blocked. Hidden scenarios carry the line `jig:hidden-scenarios` or ids `HID-<n>`; whoever writes them keeps that marking, so they can never reach the implementer.

## Hidden scenarios

Agent `jig:examiner` (Opus, medium, read-only) runs once the plan card is approved. It reads the card, the ticket, the code and the project's rules and writes up to 8 scenarios `HID-<n>` that the visible Validation leaves out: edge inputs, failures of what the change depends on, repeats and order, rules the change must keep. Each names its `basis` (the card, the ticket, a rule, or behavior the code already has); a scenario with no basis is a new requirement and is dropped. The report starts with the line `jig:hidden-scenarios` and adds `scenarios` (`id`, `scenario`, `basis`). Schema: `schema/reports/examiner.schema.json`.

The runner keeps the scenarios outside the implementer's worktree and gives them only to the verifier. The implementer's hook refuses any brief that carries them (above); it is not a sandbox, so the store must be where the implementer's tools do not reach.

Agent `jig:verifier` checks the visible and the hidden scenarios the same way and reports them apart: each item has `set` `visible` or `hidden`, and `jig pre-mr --json` marks each item of `evidence` with its `set`. A hidden scenario that demands what the card and the ticket do not say is a question, not a failure: the verifier records no verdict and ends with `STATUS: question`, and the person's answer starts verification again. Schema: `schema/reports/verifier.schema.json`.

## Learning triage

Agent `jig:learning-triage` (Opus, high, read-only) sorts one improvement note as it arrives: a note from the owner's tooling, a cost outlier of a role, a distress report, a decision the owner overrode, a review remark colleagues repeat. It walks fixed criteria with evidence: the evidence reproduces, it is already known (a rule, a check, an issue, a note), whose problem it is (`harness`, `tool`, `project`, `taste`), rule or knowledge, a machine can check it, team or personal, scope. The exit is one of `drop`, `strengthen` (an existing rule), `knowledge`, `rule` (in the format of `.jig/rules/`, with `audience` `team` or `personal`), `check` (a task to write the check; it wins over `rule` when a machine can catch it), `standard` (a merge request to the team standards), `harness-issue` (a draft without private names), `tooling-fix`. The report adds `criteria`, `exit`, `needsApproval` and the exit's proposal. Schema: `schema/reports/learning-triage.schema.json`.

Only `drop` and `strengthen` go ahead without the owner (`needsApproval: false`); the runner shows every other exit to the owner and applies it after approval. For this agent the hook denies `git commit`, `git push` and `gh`/`glab` commands that create, comment on, edit or close an issue or a merge request, or that write through `api`.
