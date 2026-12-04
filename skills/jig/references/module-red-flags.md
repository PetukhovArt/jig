# Module red flags

Screen every candidate shape before you pick. A red flag is a reason to revise or reject the shape. Terms follow `references/deep-modules.md`.

The reader to design for: an agent that sees only the files it opened, copies the nearest example and takes the shortest path that compiles. Every flag below hurts the same way: the agent edits or copies the one site it saw, with its mistakes, and the others drift. A shape passes when a change that looks right from one file is right for the whole repository.

Flags a jig skill owns (apply it):

- Shallow module: callers coordinate several entry points for one operation, or options expose internal stages (`jig:design`: Module depth).
- Pass-through method: forwards the same arguments to a method of the same shape; it fails the deletion test (`jig:design`: Module depth).
- Hypothetical seam: a port with one adapter and no second one now; a test double counts only when the tests use it (`jig:design`: Module depth, `jig:design`: Patterns).
- Testing past the interface: tests reach internal state or need exports that exist only for them (`jig:design`: Module depth, `jig:tests`: Tests).
- Exposed internal seam: a strategy, clock or storage hook on the public interface only because its own tests use it. Keep it private (`jig:design`: Module depth).
- Split ownership: more than one module writes the same state or keeps a copy of it (`jig:design`: Shared state).
- Two ways to do one task: more than one path to the same result (`jig:do-less`: One way).
- Importable internals: code outside can import the internals by a deep path. A public index plus a build or lint rule makes them unreachable (`jig:design`: System edges).

Flags detected here:

## Information leakage

Looks like: one internal decision (a representation, a policy, a wire format) appears in more than one module; transport or storage types re-exported on the interface.
Fix: give the decision one owner. Parse external data into domain types behind the interface; keep schemas, framework objects and protocol details private.

## Temporal decomposition

Looks like: modules cut by execution order (load, validate, transform, save), each repeating one representation and its invariants; one rule lives in several stages.
Fix: group by the knowledge owned. Steps that run at different times belong together when they protect the same decision.

## Hand-synced list

Looks like: two or more places list the same items; adding an item means editing every list.
Fix: keep one list and derive the others. A list that cannot be derived gets a check that fails the build when the lists disagree.
