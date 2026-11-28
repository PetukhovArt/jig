# Module design record

The page that ships with the sketch. One page, plain headings, terms of `references/deep-modules.md`.

Headings, in order: `## Problem`, `## Constraints`, `## Usage`, `## Shapes considered`, `## Chosen shape`, `## Grafts`, `## Open risks`, `## Sketch`.

- Drop a section you have nothing for, except the shapes considered.
- Constraints are facts from the grounding, each with `file:line` or the rule name (an existing type to interoperate with, a caller that cannot break, an invariant, a layer rule).
- Usage is two or three real call sites, written before the types.
- Shapes considered is a table: shape, interface (entry points), what it hides, why it lost (by depth, locality or seam placement). At least two structurally different shapes; one viable shape only when the constraints forced it, and the page says so.
- Chosen shape: data structures first, then how data flows through the signatures, the invariants the types encode, what the module deliberately does not do, what the interface hides.
- Grafts: what was taken from which losing candidate. Open risks are phrased as questions. Sketch is the path of the sketch files and the base candidate's location.

The summary for the reply and the merge request: the chosen shape in one line, the strongest losing shape and why it lost, the sketch path.
