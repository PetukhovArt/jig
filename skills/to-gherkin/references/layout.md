# Default catalog layout

Used when the project has no scenario layout of its own. A project guideline or the layout of its recent scenarios always wins.

## Folder

```
<catalog>/
├── _index.md            one line on scope, the list of stories
└── us-01/
    ├── _index.md        story text, then sections S1, S2 … as H2 headings
    └── s3-period.md     a long section in its own file
```

Section `SN` holds one happy path `HP-0N` and its extensions. Numbering runs through the whole story: S1 holds HP-01, S2 holds HP-02. Move a section to its own file when the story page gets hard to scroll. Name the catalog folder as the project's docs already do (`scenarios`, `features`); keep one `us-NN` folder per story, because the validator numbers per story folder and the folder prefixes the scenario ID.

## Frontmatter

Only when the docs site needs it (Docusaurus, Hugo, MkDocs with a meta plugin): copy the keys the other pages use. A typical pair is `title` and `order` (or `sidebar_position`). Quote a `title` that contains `: `.

```md
---
order: 1
title: US-01
---

As an operator, I want to stop and resume the event feed, so that I can read records without the table moving.

---

## S1: Viewing the journal

<gherkin blocks>
```

A section in its own file carries `title: "S3: Choosing a period"` and the next `order`.

## IDs and tags

One fenced ```` ```gherkin ```` block per scenario: the tag on the first line, the scenario line on the second.

| Kind | Tag | ID in the title | Full scenario ID |
|---|---|---|---|
| Happy path | `@happy-path` | `HP-NN` | `us-01/HP-02` |
| Alternative | `@alternate` | `HPNN-ALT-NN` | `us-01/HP02-ALT-01` |
| Exception | `@exception` | `HPNN-EXC-NN` | `us-01/HP01-EXC-03` |
| Test case | `@test-case` | `HPNN-TC-Pos/Neg/Perf-NN` | `us-01/HP03-TC-Neg-01` |

`NN` is two digits. Alternatives and exceptions count separately per happy path, from 01, in file order. The `HPNN` of an extension is the happy path it extends. Test cases only when the user asks. The full scenario ID names the replay step.

## Keywords

Use the language of the project's scenarios. The validator accepts English and Russian:

| English | Russian |
|---|---|
| `Scenario:` / `Example:` | `Сценарий:` / `Пример:` |
| `Given` | `Дано` |
| `When` | `Когда` |
| `Then` | `Тогда` |
| `And` / `But` | `И` / `Но` |

Another language: write it, and run the project's Gherkin runner instead of the validator.

## Worked example

```gherkin
@happy-path
Scenario: HP-02 Stopping the feed
  Given the journal is receiving records

  When the user clicks "Stop"

  Then new records stop appearing
  And the loaded records stay in the table
  And the button reads "Start"
  And the acknowledge buttons are disabled with the tooltip "Available while the journal is running or a period is chosen"
```

```gherkin
@exception
Scenario: HP01-EXC-05 The server returns no data for the unit
  Given the journal is open

  When the server answers the records request with an error

  Then the cause shows under the table:
    | Cause                                  | Text                |
    | the unit is missing in the source      | Model not found     |
    | the connection account has no rights   | No access to data   |
```
