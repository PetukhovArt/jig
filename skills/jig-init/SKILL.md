---
name: jig-init
description: "Set jig up for this project, or settle it after the project changed: discover tools by the jig catalog, ask the user only what code cannot know, write an explicit .jig/config.jsonc, set up the tools the user chose with their own commands, propose the personal UI driver commands, then run jig doctor. Use for /jig-init, or when session start says run jig init or jig init --update."
disable-model-invocation: true
argument-hint: "[--update]"
---

# jig init

At runtime jig reads only `.jig/config.jsonc` (in git) and `.jig/config.local.jsonc` (personal, outside git, laid over the shared file). A catalog tool or proof that the config does not name never runs. This skill writes that explicit config.

CLI: `node "<root>/bin/jig.mjs" <command>`. `<root>` is the plugin root: `${CLAUDE_PLUGIN_ROOT}` when the agent sets it, otherwise the directory two levels above this file. Config schema: `<root>/schema/config.schema.json`.

Read `<root>/skills/worker/SKILL.md` (Questions) before the first question and follow it. Ask in your reply, as text; never through a blocking question tool.

## Procedure

1. Discover. Run `init` (`init --update` when `.jig/config.jsonc` exists or the argument says so). It writes nothing: it prints what the catalog found, the drift against the current config, the questions code cannot answer and a proposed config. When its `type check:` line shows a script that takes files, the proposal already holds `"tsc": false` and the `types` check: keep them, the project owns type checking.
2. Read the repo for the rest (`package.json` scripts, README, CI files, workspace layout). A fact found there is not a question: the dev and install commands usually are in the scripts.
3. Ask what is left, one question block per choice, each with a recommendation: the commands that run the app and install packages, when the repo did not say and the config has no `slots`; whether UI changes get proven in the running app, and with which app control tool when several are available; whether a module-layer checker enforces the layers. Do not ask about the comment gate (on by default). A tool the project has but the user wants off is written as `false`, so the next start does not report drift.
4. Write `.jig/config.jsonc` from the proposal and the answers; the keys are in `docs/configuration.md`. With `--update`, keep every setting the user wrote and add or remove only what the drift names. Personal differences go to `.jig/config.local.jsonc`. jig runs no project git hooks: a check needed earlier than the commit gets its own `checks` entry.
5. A tool the user chose and the project has not set up (an app control tool, a module-layer checker): set it up with its own init command and docs, review what it generated against the project (for an app control tool, the app run command), then add its catalog key when the catalog has one.
6. Module-layer checker, when the tool catalog found one and the user wants it:
   - The layers are the user's decision. Port on your own only a rule with a one-to-one translation from an existing boundaries lint (such as `eslint-plugin-boundaries`); leave that lint installed and untouched, and add its rule glob to `"eslint": { "ignoreRules": [...] }` so jig stops reporting it.
   - Everything else is a question, one at a time, with the lines it comes from and a recommendation: a layer or slice the config does not name, a rule with no one-to-one form, a folder that breaks the layering today (legacy, a shared dump, a generated folder), the project's existing suppressions. Legacy goes to the checker's baseline or a named override the user picks; never loosen a layer's rule to make legacy pass.
   - Run the checker over the project, put today's violations in its baseline, and show the user the diff of its config and the baseline size before you go on.
7. UI driver, when the project has UI and a `ui` profile: look for an app control tool (App control in `skills/jig/SKILL.md`). Found: propose `ui.driver` command templates (placeholders `{width} {height} {pointer} {theme} {locale} {state} {out} {target}`), show them and write them to `.jig/config.local.jsonc` only after the user confirms: the tool is the person's, not the project's. None found: leave `ui.driver` empty (`jig ui prove --collect` is the path then). Propose `ui.reference.fetch` (`{source} {out}`) the same way when a design tool is available.
8. Verify. Run `doctor`; fix every `warn` that says found, not in config, or binary not installed, and run it again until each catalog entry is running, `off in config` or `not used`.
9. Report: the config written, what each answer changed, what was set up, and the final `doctor` lines that are not `ok`.
