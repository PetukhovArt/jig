# Flows, skills and agents

Without `/jig`, only the hooks run, and a small task goes in one shot. `/jig <task>` (fallback `/jig:jig`) is invoked by the user only. It restates the task with a done check, picks one of six flows (`feature`, `bug-fix`, `ui`, `mr-watching`, `afk-mode`, `investigation`) and, when one fits, a variant of it (`flows/<flow>/<variant>.md`, listed in the flow between generated `variants` markers), and copies the steps into the todo list. Its rules for evidence, autonomy and questions sit in `skills/jig/SKILL.md` itself, next to the discipline index: one line per discipline skill (`prove`, `do-less`, `design`, `code`, `tests`, `ux`, `docs`, `domain-model`, and `worker` for how to work) with its trigger. A discipline is invoked when a flow step or `Skills:` line names it or its trigger matches; an agent preloads the ones in its `skills:`.

Every code-changing flow ends with the shared [`mr`](../skills/jig/flows/mr.md) step: the `jig-review` skill in mode `pre-mr`, UI proof, `jig pre-mr`, then the merge request. The flow list is in the [README](../README.md#usage).

Any flow that changes code decides whether the task touches the UI, by the model's judgment of what the user will see, and records it with `jig ui scope ui|none "<why>"`. UI work goes through the [`ui`](../skills/jig/flows/ui.md) flow, which `feature` and `bug-fix` hand their UI part to (it replaced `ui-match`). It reads the project's `ui` profile, collects the references of the task (design links, screenshots, a Claude design, an old implementation, a text spec; none found: it asks once) and records them with `jig ui reference`, prepares each as a PNG and a node tree before code, or without a reference works from the project's design system and the nearest similar screen (a new screen gets two prototypes and the user picks), takes a reuse inventory before code, proves the change with `jig ui reuse`, `jig ui mockup` and `jig ui prove` ([UI proof](ui-proof.md)), runs up to three rounds of the read-only agent `jig:ui-reviewer`, and about a difference from the reference asks the user once, as a list, because a design can be outdated. In afk it decides by its guess and marks the deviation "decided by the agent". Accepted deviations go to `.jig/ui/<branch>/deviations.md` and onto the evidence page. A UI miss the user reports becomes an eval case and a check through skill `correct`.

Acceptance is written before code by skill `to-gherkin`: scenarios in the project's behavior catalog, or for a small task an HP/ALT/EXC list (happy path, alternative, exception) with no files. Each key guarantee names a measurable result and an independent observation, such as a second client's read after concurrent saves. A scenario ID is the contract: the replay step that drives the scenario in the app carries it as its name, agent `jig:verifier` checks each ID by running it, and `jig pre-mr verdict --report <file>` records the result per ID.

Subagents are agent files in `agents/` ([agents](agents.md)): each names a model and an effort; on another host `jig tiers` maps the model's tier to that agent's models (overridable in `~/.jig/config.jsonc`).

`jig-task-status` keeps the decision trail of a long or unattended run: one TSV row per decision, step or question in `.jig/runs/<branch>/task-status.tsv`, and a page built from it on demand; `afk-mode` follows it.

## Who starts a skill

A skill with `disable-model-invocation: true` runs only when the user types it: the model does not see it in its skill list. jig leaves a skill to the model only when something other than the user must start it.

| skill | started by | why |
| --- | --- | --- |
| `jig` | user | flows are opt-in: without `/jig` a small task goes in one shot; open to the model, it would wrap every task in a flow |
| `jig-init` | user | it writes `.jig/config.jsonc`, the file that decides what gates the model; the session-start line points the user to it |
| `jig-review` | user or model | the `mr` step of every code-changing flow runs it in mode `pre-mr` |
| `jig-review-cycle` | user or model | a schedule (`/loop 2h /jig-review-cycle`, a headless run) fires it without the user |
| `jig-slots` | user or model | flows ask for a worktree or a slot mid-task |
| `jig-task-status` | user | flows that keep a trail (`afk-mode`, `metric-climb`, `custom-flow`) read its file and call `jig task-status` directly; the skill is for the user's own runs |
| `grill` | user | it interviews the user one question at a time; whether to be interviewed is the user's call |
| `domain-model` | user or model | flows and `grill` follow it when they name something or meet a decision worth an ADR; agents `jig:module-sketcher` and `jig:deepener` load it through their `skills:` |
| `to-gherkin` | user or model | `feature` and `bug-fix` write their acceptance with it before code, and `jig:verifier` checks it by scenario ID |
| `to-spec` | user | it writes a spec from the conversation; no flow needs a spec to start |
| `to-tickets` | user or model | the user starts it to publish tickets after approving the slices; agent `jig:splitter` loads it through its `skills:` and only reports the slices |
| `correct` | user | it changes the repository's checks and instruction files; a schedule (`/loop 7d /jig:correct`) may start it, then it only proposes |
| `jig-explain` | user | it answers a request for a visual explanation; open to the model, it would fire on every "explain" |
| `jig-visual-mr` | user or model | the `mr` step of every code-changing flow writes and publishes the description with it |
| `jig-video` | user or model | the user asks for a video of a feature mid-task; hidden from the model, the agent builds its own recorder instead. It never starts one unasked and waits for the user's go-ahead before it takes the screen |

A new skill takes `disable-model-invocation: true` unless a flow, a role or a schedule must start it, and gets a row here naming that caller.

## Authoring

Flows and agents carry frontmatter, `name` and a one-line `description`, so an agent sees what each is for without opening it. `npm run build` generates the flow list and the discipline index in `skills/jig/SKILL.md`, the variant list of each flow, the agent index `skills/jig/references/roles.md` and the collapsed lists of all flows, skills and agents in the README from it; `jig build` rejects an agent or flow mention that names no file. It also rejects a skill whose `name` differs from its folder (Claude Code lists a skill by `name`, Cursor runs it by folder), and a slash command, link or path in the README, `docs/` or a skill that names nothing the plugin ships, including a flow missing from the README flow table.
