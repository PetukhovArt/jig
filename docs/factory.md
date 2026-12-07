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
