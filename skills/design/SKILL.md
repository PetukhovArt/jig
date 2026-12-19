---
name: design
description: "Apply before code crosses a function boundary, for a novel interface or data shape, state that several actors write, or a change other code depends on."
user-invocable: false
metadata:
  kind: discipline
---

# Design

## Module depth

Vocabulary (module, interface, depth, seam, adapter, leverage, locality) and red flags: `skills/jig/references/deep-modules.md`. Use its terms exactly.

- Write the caller's usage first: the import, the call, what comes back. The interface follows from it.
- The interface is everything a caller must know: the types, plus invariants, ordering, error modes, configuration. Count all of it.
- A deep module hides much behavior behind a small interface. Ask: fewer entry points? simpler parameters? more hidden inside?
- Deletion test: delete the module in your head. Complexity that vanishes was a pass-through; complexity that reappears in every caller was earning its keep.
- A seam goes where behavior varies now. One adapter is a hypothetical seam; two adapters make it real (section Patterns picks the shape).
- Design it twice: at least two structurally different shapes, not two variants of one. Compare them by depth, locality and seam placement, one criterion at a time (section Design it twice).
- Test through the interface. A test that has to reach past it says the module has the wrong shape.
- Prefer deepening a module that already exists over adding a new one next to it.
- Parse external data into domain types behind the interface; wire and framework types stay off it (section System edges).
- A shape that adds layers between a question and its answer loses, whatever its depth (skill `jig:code` (Reader cost)).

## Design it twice

- Name the data shape before writing logic. When the data structure is right, the surrounding code becomes obvious.
- For a novel decision, sketch two or three structurally different options (types and signatures, not prose) and compare them side by side before committing. Record the losing options and why they lost, one line each.
- A new requirement: redesign as if it had been foundational, propagate it through every reference, then deliver the redesign in small steps.
- A decision you can settle by running something is settled by a prototype, not by debate.

## Patterns

- A pattern is justified by a second variant, caller or representation that exists now. One variant is just code.
- Function, closure or plain object by default. A class only when it owns mutable state, a lifecycle or an identity that must stay inside.
- Switch or if-chain on a type that recurs: one registry (a map of functions) both sites share. A closed set: a union and an exhaustive switch with a `never` default, so a new variant breaks the build.
- Duplicated conditional creation: a factory function, not a class hierarchy, unless the variants carry behavior.
- Another interface at a boundary: an adapter, a pure function that parses (never `as`) and changes neither side.
- Behavior that depends on a phase: a union plus a transition function. Flags that combine into invalid states are the sign.
- Optional behavior around a call (cache, retry, log): a wrapping function.
- Fixed algorithm, varying steps: pass the steps as functions, no subclass. All steps vary: that is a strategy.
- Many listeners to one source: a typed contract owned by the source; `on` returns the unsubscribe.
- Undo or queue: commands as values; across a process or the network a serializable union, not an object with methods.
- Middleware: order is a contract. Name what each handler reads and changes, and test the order; a handler that mutates the request is where races start.
- One shared instance: the module-level export is the singleton. Pass it as a parameter where a test needs another.
- Service locator: no. It hides dependencies; inject them, the module system already locates.
- Object pool: only after a profile shows the allocation cost. Else it adds leaks and stale state.
- An import cycle: the lower module defines the interface, the higher one implements it, or extract the shared part.

## System edges

- Parse untrusted input into a trusted type once, at the boundary. Downstream code trusts the type and does not re-validate.
- Ask "is this data crossing a system boundary right now?" If not, validation is redundant.
- Keep framework and boundary types out of the domain's public surface.
- Business logic is a pure function of its inputs; effects live at the edges.
- Another module's internals are reached only through its public index or its registered API, never by a deep path.
- A lower layer never reaches into a higher one. When it seems to need to, the knowledge belongs lower.
- Moving code into another layer to dodge a boundary is still a boundary violation.

## Shared state

- Trace overlapping writes by two actors, switching objects mid-save, stale replies and retries. Check the target and winning revision or conflict by independent read.
- Give each actor its own file, key, branch or worktree before reaching for a lock. A lock is a reason to revisit the design: first ask why two actors write the same thing.
- State has one owner. Others read and write it only through the owner's API.
- An API that is correct only in a certain call order (init before use) enforces that order or removes it.
- Derive each step from current state. Detect stale leftovers. Run twice, crash anywhere, rerun to convergence.

## Change impact

- Ask what else reads, calls, imports, serializes or schedules what you change: callers, subscribers, persisted data, wire formats, timing, configuration.
- Look where search stops: library source, generated code, string keys, reflection, other repositories that consume the contract.
- Name the one fact the change is safe because of (for example "this call only drops entries that are already dead").
- Prove the fact up the ladder and say where you stopped: stated → `file:line` → failure path walked step by step → run (a script calling the real code) → reproduced in the app.
- A risky change gets its fact to "run" at least.
- A contract between client and server is reviewed with both sides in view.
- If the fact cannot be proven, the change is not safe yet: narrow it, guard it, or ask.
