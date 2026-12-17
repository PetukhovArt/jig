# Agents

The core and its event model do not depend on the agent: the CLI `bin/jig.mjs` (Node >= 20, no runtime dependencies) takes hook events through a thin adapter per agent (`hook <name> --agent claude|codex|grok|opencode`; without the flag the agent is told by its environment). Adapters exist for Claude Code, Codex CLI, Grok Build and OpenCode; Cursor needs one.

Each role in `agents/` lists its allowed tools in `tools`. Claude Code and Grok Build use the Claude tool names. Shell access can still change files, so the host must enforce filesystem restrictions when isolation is required.

- **Claude Code**: the plugin's `hooks/hooks.json`.
- **Antigravity**: `jig hooks agy --install` copies the roles and skills into the managed plugin. Run it again after changing roles. The installer maps file operations, commands, task output and delegation to native tools. Use shell commands for file searches when available.
- **Codex subagents** inherit session tools. The coordinator passes the role and worker instructions to a fresh subagent. The tool lists guide the worker. The parent session sets the sandbox and permissions.
- **Grok Build** reads the same plugin hooks from the Claude Code install, from the copy Claude Code keeps in its plugin cache (`installPath` in `~/.claude/plugins/installed_plugins.json`), not from a directory marketplace's source: after changing a local checkout, `claude plugin update jig@<marketplace>` refreshes that copy. A headless run needs `--trust` for the project's instructions and hooks, an interactive one `/hooks-trust` once per project.
- **Codex CLI** does not run a Claude plugin's hooks: `jig hooks codex --install` writes jig's entries into `$CODEX_HOME/hooks.json` (default `~/.codex`), marked `_jigManaged`, next to the user's own; `--uninstall` removes only them, and the bare command prints them. Codex asks to trust them once in `/hooks` (`codex exec --dangerously-bypass-hook-trust` for automation). Codex sets no project directory variable, so the session's root is the git top level of its directory at session start, kept for later hooks of that session.
- **OpenCode** runs no command hooks, only JS plugins: `jig hooks opencode --install` writes `$OPENCODE_CONFIG_DIR/plugin/jig.js` (default `~/.config/opencode`), a loader that pins the plugin root it was installed from; `--uninstall` deletes that file only when it is jig's, and the bare command prints it. At each OpenCode start the loader picks the current root: a root inside a Claude Code plugin cache (`<config>/plugins/cache/<marketplace>/jig/<version>`, `<config>` = `CLAUDE_CONFIG_DIR`, default `~/.claude`) is replaced by jig's `installPath` from `<config>/plugins/installed_plugins.json`, so `claude plugin update` does not strand it; a checkout, or any failure, keeps the pinned root. The plugin runs `jig hook <name> --agent opencode` with Claude Code shaped input: `tool.execute.before` for `pre-edit` and `pre-shell` (a deny throws, and the model reads the reason), `tool.execute.after` for `post-edit`, `touch` and `post-shell` (context appended to the tool output), `chat.message` for `user-prompt-submit`, the system prompt for `session-start` and `compact`, `session.idle` of a top-level session for `stop` (a block sends its reason as the next prompt). The stop follow-up needs a running OpenCode, the TUI or `opencode serve`: one-shot `opencode run` exits at the first idle. Its `config` hook adds, in memory only, jig's skills (the `skills` of `.claude-plugin/plugin.json`) to `skills.paths`, the subagents `jig-max`, `jig-pro`, `jig-balanced` and `jig-fast` (on the first model of the tier in `tiers.opencode` of `~/.jig/config.jsonc`, else the session's model; allowed to spawn, which the built-in `general` is not, so a review runner can run its finders) and `subagent_depth: 3` when unset; a user agent of the same name overrides jig's fields. OpenCode's `task` tool takes no model, so a role runs on a tier as `subagent_type: jig-<tier>`; the effort is not passed. OpenCode sets `OPENCODE=1` for the commands it runs, which `jig tiers` reads as agent `opencode`; the project root is OpenCode's worktree, passed as the hook's working directory. No `subagent-start` yet. A failing or slow hook never stops OpenCode. `JIG_DEBUG=<file>` (`1`: `jig-opencode.log` in the temp directory) appends one JSON line per hook run: time, hook, duration, exit code or signal, timeout, the stderr tail, unparsed stdout, a spawn error.

Which instruction files each agent loads by itself, which jig adds per touched path, and the matrix that checks it: [hooks](hooks.md) and [evals](evals.md).

The deterministic parts of the skills are `jig` commands, which run in any shell. What remains as a shell snippet (forge calls, `git` one-liners) is written for a POSIX shell, which Claude Code on Windows provides as Git Bash; a skill gives the PowerShell form where it differs. Paths to the CLI are quoted (`node "<root>/bin/jig.mjs"`), so a plugin root with a space works.

The project root is `JIG_PROJECT_DIR` when set, else the variable the agent sets (Claude Code and Grok: `CLAUDE_PROJECT_DIR`), else the git top level of the session's starting directory.

## jig's own agents

A role a flow spawns again and again is an agent file `agents/<name>.md` in Claude Code format: `name`, a one-sentence `description`, `model` (an alias: `opus`, `sonnet`, `haiku`, `fable` or `inherit`), `effort`, `maxTurns`, `tools`, and `skills: [jig:worker]`, which loads the shared ground rules of `skills/worker/SKILL.md`; an agent that names things adds a knowledge skill (`jig:domain-model`). Claude Code spawns it as `jig:<name>`; a host without plugin agents spawns a subagent told to read the agent file and the SKILL.md of each skill it lists. Every subagent jig spawns is such an agent.

### The report a runner reads

The last message of a jig agent is its report: the first line `STATUS: done|issues|blocked|question`, the output its role asks for, and one fenced `json` block that ends the message. The block matches the role's schema, `schema/reports/<role>.schema.json`; every role schema extends `schema/reports/report.schema.json`:

| field | holds |
| --- | --- |
| `status` | the same value as the STATUS line |
| `summary` | what changed or what was found, with `file:line` |
| `evidence[]` | each command run and what it printed, each check and its result |
| `notChecked[]` | what was not verified and why; empty only when everything was run |
| `decisions[]` | `decision`, `why`, `reversible`, `by` (`agent`, `human` or `rule`), `rule` when a rule decided |
| `questions[]` | `question`, `options`, `recommendation`, `why`; at least one when `status` is `question` |

A role adds its own fields: `jig:verifier` a `verdict` and `items`, `jig:fixer` `threads`, `jig:breaker` `bugs`, `jig:journal-auditor` `issues`. A runner reads the last `json` block of the message and validates it against the schema with any JSON Schema 2020-12 validator, so a host without hooks gets the same contract. jig's schemas use only the keywords its own checker reads; `npm run build` rejects any other keyword, a role without a schema and a schema without a role.

The hook checks the report in two places and sends a bad one back once with `decision: block`, naming each field that fails (`$.decisions[0].reversible: missing`), and journals a `report-block`:

- **A subagent**: `SubagentStop` with matcher `^jig:`; the role is the agent type without `jig:`. A report sent through the `SubagentHandback` tool is read from that call in the agent's transcript.
- **A top-level session** that a runner starts as a role: the runner sets `JIG_ROLE=<role>` (`verifier` or `jig:verifier`) in the session's environment, and the end-of-turn hook checks the last assistant message the same way before its other checks. No host agent type is needed. The check needs the host to pass the last message to the hook (Claude Code and Codex do; OpenCode does not, so there it is skipped).

## The harness pyramid

The bottom layers (execution, safety, verification) are durable and get the investment; the top layers (context, orchestration, evolution) get thinner as models absorb them, so jig keeps them small.

| Layer | jig part |
| --- | --- |
| Verification | checks after an edit and at the end of a turn over the tools named in `.jig/config.jsonc` (tsc, ESLint, oxlint, stratum, the project's own `checks`); UI proof before the merge request (`jig pre-mr` checks the receipts of the `ui` flow; the app control tool is the model's choice) |
| Safety | deny before an edit: suppressions and new or reworded comments always, new test cases once with their rules |
| Execution | feature worktrees (`jig worktree`) and slots with a warm dev server (`jig slot`) |
| Context | discipline skills (`skills/<name>/SKILL.md`, `metadata.kind: discipline`), indexed in `skills/jig/SKILL.md`; the project's `AGENTS.md`/`CLAUDE.md` chain for each path the agent touches ([hooks](hooks.md)) |
| Orchestration | `/jig`, flows, review (`jig-review`, `jig review-plan`), the decision trail (`jig task-status`) |
| Evolution | the journal, `jig loop` and skill `correct`, run on request or on a schedule |

## What each agent offers a plugin

Checked October 16, 2026: Claude Code 2.1.300-2.1.301, Codex `6ae8b8a`; "secondhand" means forum reports only.

| Capability | Claude Code | Cursor | Codex CLI |
| --- | --- | --- | --- |
| Root `plugin.json` (Agent Plugins 1.0) | no | skills and MCP only | yes, read first |
| `.claude-plugin/plugin.json` | yes | no | yes, if there is no `.codex-plugin` |
| Hooks in a plugin | `hooks/hooks.json` | only via `.cursor-plugin` | `hooks/hooks.json`, unknown keys rejected |
| Agents in a plugin | yes | only via `.cursor-plugin` | no |
| Skill namespace | `/plugin:skill`, bare name without a collision | none (secondhand) | `plugin:skill` |
| `disable-model-invocation` | yes | yes | no, `agents/openai.yaml` instead |
| `paths` on a skill | yes | yes | no |
| Stop forces continuation | `decision: block` | `followup_message` (up to 5) | `decision: block` |
| Context on prompt submit | yes | no | yes |
| Context after an edit | `PostToolUse` | `postToolUse` only | `PostToolUse` |
| Context on subagent start | yes | no | yes |
| Plugin root path | `${CLAUDE_PLUGIN_ROOT}` | `${CURSOR_PLUGIN_ROOT}` | `CLAUDE_PLUGIN_ROOT` in the environment |

Checked November 10, 2026 for project instructions: Claude Code 2.1.321, Codex CLI 0.167.0, Grok Build 1.0.77. A jig Codex plugin installed from a local marketplace ran none of its hooks; the user-level `hooks.json` does.

| Instruction files | Claude Code | Codex CLI | Grok Build | OpenCode 1.19.5 (read from its source, not run) |
| --- | --- | --- | --- | --- |
| At start | `CLAUDE.md`, `CLAUDE.local.md` from the launch directory up, with `@path` imports; `AGENTS.md` instead when there is none | one `AGENTS.override.md` or `AGENTS.md` per directory, git root to launch directory | `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, git root to launch directory, in a trusted folder only | all `AGENTS.md` from the launch directory up to the git root; `CLAUDE.md` when there is none, then `CONTEXT.md`; plus `~/.config/opencode/AGENTS.md` or `~/.claude/CLAUDE.md` |
| Below the launch directory | on `Read` of a file there; `InstructionsLoaded` reports `CLAUDE.md` and imports | not loaded; the prompt asks the model to look | not loaded; the model is told the paths | on `read` of a file there: the first of `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md` per directory, appended to the tool output |
| Outside the launch directory (a sibling worktree) | not loaded | not loaded | not loaded | not loaded |
| Deny with a reason the model reads | `PreToolUse` `permissionDecision` | `PreToolUse` `permissionDecision` | `PreToolUse` `permissionDecision` | an error thrown in `tool.execute.before` |
| Context after a tool | `PostToolUse` `additionalContext`, over 10,000 characters saved to a file | `PostToolUse` `additionalContext`, about 2,500 tokens | `PostToolUse` `additionalContext` | `output.output` changed in `tool.execute.after` |
| Edit tool name | `Edit`, `Write`, `MultiEdit`, `NotebookEdit` | `apply_patch`, the patch text in `tool_input.command` | Claude Code names | `edit`, `write`, `apply_patch` (`patchText`); jig passes them on as `Edit`, `Write`, `apply_patch` |
