# Deepening report

The report of `flows/feature/deepening.md`, step 4: one self-contained HTML file in the OS temp directory. Tailwind and Mermaid come from CDNs; the only other scripts are the copy buttons. Use Mermaid for graph-shaped diagrams and hand-built divs or inline SVG for the rest (a thick box for the deep module, a dashed line for a seam, a red arrow for leakage), so the diagrams do not all look alike.

Header: repo name, scope, date, a one-line legend. No introduction.

The diagrams carry the weight; the prose is sparse and uses the terms of `skills/jig/references/deep-modules.md` and the project glossary (never "component", "service", "API" or "boundary" for module, interface or seam). It is written in the language the user writes in; code names stay as they are. If a diagram needs a paragraph to be understood, redraw it.

Each candidate is one `<article id="card-<n>">` with:

- A short title that names the deepening.
- Badges: the strength (`Strong`, `Worth exploring`, `Speculative`) and the dependency category of `deep-modules.md` (`in-process`, `local stand-in`, `remote but owned`, `true external`). The flow reads this category.
- The files, monospaced.
- A before and after diagram, side by side.
- Problem and solution: one sentence each.
- Wins: bullets of at most 6 words, in glossary terms ("locality: bugs concentrate in one module", "Delete 4 shallow wrappers"), never "cleaner code".
- An ADR callout in one line, when the candidate touches one.
- A copy button with `/jig deepening <report path>#card-<n>`, so a later session starts from this card.

End with the top recommendation: the candidate name, one sentence why, a link to its card.
