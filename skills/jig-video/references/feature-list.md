# Feature list

The feature list is the contract of the video: every item is shown or narrated, and nothing outside it is. It lives in `<workdir>/features.md`.

## Source of the items

- The project may already define how a change is told to its readers: look at the pointers in `AGENTS.md` / `CLAUDE.md`, then search the docs (`git grep -il -E "changelog|release notes" -- "*.md"`). Found: its format, item types and writing rules govern the list.
- An MR or PR with a changelog block in that format: take its items as they stand and check each against the diff; an item the diff does not back is dropped and reported to the user.
- No block, or a bare commit range: read the diff (`git diff <base>...<head> --stat`, then the files behind each user-facing path) and write the items yourself.

Each item is **what the user got**, one sentence in the product's language, with no file or symbol names. Only types a viewer can see (`feat`, `fix`, `perf`) become items.

## Columns

- **Show**: the UI path that demonstrates it, from the MR's "how to test" section when it has one, else from the code (menu label, button, route).
- **Proof**: what on screen proves the item (a new window, a value, a message). The viewer must see the difference, not infer it.
- **Mode**: `show` when the path is reachable in the running app with its current data; `narrate` when it needs something the demo cannot stage (second monitor, permissions, a crash condition). A `narrate` item gets one sentence in a neighbouring step.

Default format, when the project has none:

```markdown
# <MR title>

| # | Type | Item | Show | Proof | Mode |
|---|------|------|------|-------|------|
| 1 | feat | A report opens in a separate window | tab context menu, "Open in separate window" | a second window with the report | show |
| 2 | fix | reopening a closed tab no longer shows an empty canvas | close tab, reopen | canvas renders | show |
```

1 to 5 items; more than 5 means the video needs splitting per item group: ask the user.

Done when every item has Show, Proof and Mode, and the user has seen the table and answered: edits applied, or approved as is.
