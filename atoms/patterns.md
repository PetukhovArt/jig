---
name: patterns
description: "Apply when designing a module interface with two or more variants, or when untangling complex code: a switch on type, an instanceof chain, duplicated conditional creation, an import cycle."
metadata:
  group: Design
---
# Patterns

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
