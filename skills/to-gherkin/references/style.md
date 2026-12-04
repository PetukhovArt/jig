# Step line wording

Analysts, testers and developers read the scenarios; a person or a replay step runs them in the app. A step line either sets a state the reader can reproduce or names something the reader can see.

## Layout

- One action per When line; a second action is an And under it.
- Two-space indent; one blank line between the Given, When and Then groups.
- A dialog or a two-stage flow may chain When / Then / When / Then. Stop at the one outcome the scenario is about.
- A state check with no action may skip When: Given sets the state, Then names what is visible.
- A table under a step line (`| Cause | Text |`) replaces a run of near-identical scenarios that differ in one input and one text.

## Content

- **Actor**: "the user" for the person; the named UI part ("the journal", "the Period window") or the named back end ("the server") for the rest. Not "the system" when a concrete part is known.
- **UI text in straight double quotes, verbatim**: `clicks "Acknowledge all"`. Copy it from the code or the screen, with its special letters, ellipsis `…` and inner quotes.
- **Setting and section names as the UI shows them**, unit suffix included: `"Autoscroll range (days)"`, `in the "Period" section`.
- **Observable outcomes only** in Then: what appears, disappears, becomes disabled, which text or notification shows, what lands in a file. No component names, store fields, RPC methods or SQL. A back-end effect counts only when the user can see it.
- **Concrete values** over abstractions: `is set to 5`, `"Records: 1 of 8"`. An angle-bracket placeholder only for a value that varies per run: `"<component> Events <dd.mm.yyyy hh-mm-ss>.csv"`.
- **Defaults stated**, not assumed: when the outcome depends on a setting, Given sets it.
- **Title** says what is checked in a few words: `HP03-ALT-04 Cancelling the period choice`.
- An exception names the cause in When and the visible reaction in Then, plus what stays unchanged (`And the record stays unacknowledged`).
