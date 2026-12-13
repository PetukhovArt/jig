---
name: factory-lite
description: "run a narrow ticket with intact proof."
---
# factory-lite

**Lite is opt-in. The same delivery evidence applies.**

Skills: worker.

1. Use [factory pre-review](../references/factory-pre-review.md) to read the pinned Berth profile and reviewer. Only `profile: "lite"` selects Lite; for `profile: "full"`, follow [factory](factory.md) at `triage` with the same reviewer. An unreadable selection blocks the run. Selecting Lite does not change the reviewer.
2. In the linked candidate worktree, before planning or editing, run `jig review-handoff bind --berth` to bind it to this pinned Lite coordinator. Never bind the source checkout. If binding fails, stop. Run `lite-plan` from `blueprints/factory-lite.json`. Follow [factory](factory.md) for role isolation, reports, rounds, state transitions and gates, substituting this blueprint. The plan role is the only one that classifies before editing. A Full classification asks for a new Full-pinned run before editing. Never change profiles inside a pinned session or its marked worktree. A restart uses a clean worktree. A blocked or questionable plan asks the owner. If the ticket is edited while planning, repeat Lite planning before any edit. Never plan a proxy for missing data or access.
3. For an eligible plan, run `lite-implement`, `lite-pre-review`, `lite-env-ready`, and `lite-verify`. Use the shared pre-review contract: one targeted local role or one signed external review, never a substitution. Before verification, run `jig pre-mr behavior changed|none` for the reviewed changes, independent of visual scope, so required break-it uses the prepared fixture. Ask before expanding scope; if medium/high risk or wider reach is discovered after editing, stop. The owner can order a Full restart from a clean base. Preserve the existing branch; never force-reset it. Do not treat an answer as permission to waive a required check.
4. Before entering `lite-review`, follow the Full evidence and delivery rules, with two changes:
   - Use `jig blueprint verify-evidence --lite <lite-plan.json> <lite-pre-review.json> <lite-env-ready.json> <lite-verify.json> --base <MR target> --write-lite-evidence <file>`. Keep the evidence file outside the worktree and pass it to delivery. With an external reviewer, append `--external-review <id>` to Verify's command and to `jig pre-mr`; the signed receipt is mandatory. Never invent an examiner receipt. The clean review and verification must bind to the same HEAD; a move, code edit or new commit requires re-review and re-verification.
   - Follow the `jig-visual-mr` skill to prepare and open the MR, using `jig pre-mr <MR target> --factory --lite-evidence <file> --json`. The visual skill's ordinary pre-mr report is for rendering only and cannot replace this factory delivery gate. Delivery requires a fresh effective low risk rating for the whole candidate. No gate waives a real-app or real-DEV requirement. Check the project's required CI for the exact submitted commit before handing it back for review. Opening the MR does not authorize merging it.
