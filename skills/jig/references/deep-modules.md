# Deep modules

Design modules with a lot of behavior behind a small interface, placed at a seam where behavior varies, tested through that interface. Callers get leverage, maintainers get locality.

## Glossary

Use these terms exactly in sketches, records, decisions and review threads. One word per idea is the point.

- **Module**: anything with an interface and an implementation, at any scale: a function, a class, a package, a slice across tiers. Not "unit", "component", "service".
- **Interface**: everything a caller must know to use the module correctly: the type signature, plus invariants, ordering constraints, error modes, required configuration, performance characteristics. Not "API" or "signature": both name only the type-level surface, and the TypeScript `interface` keyword or a class's public methods are too narrow.
- **Implementation**: the code inside a module. Distinct from adapter: a small adapter can have a large implementation (a Postgres repository), a large adapter a small one (an in-memory fake). Say "adapter" when the seam is the topic, "implementation" otherwise.
- **Depth**: leverage at the interface: how much behavior a caller or a test exercises per unit of interface it has to learn. **Deep**: much behavior behind a small interface. **Shallow**: the interface is nearly as complex as the implementation. Depth is not the ratio of implementation lines to interface lines: that rewards padding. A deep module is not a deep call chain: a chain scatters understanding across layers.
- **Seam**: a place where behavior can change without editing that place; the location where a module's interface lives. Where the seam goes is a decision separate from what goes behind it. Not "boundary": that word is taken by bounded contexts.
- **Adapter**: a concrete thing that satisfies an interface at a seam. Names a role (the slot it fills), not its content.
- **Leverage**: what callers get from depth: more capability per unit of interface learned. One implementation pays back across every call site and every test.
- **Locality**: what maintainers get from depth: change, bugs, knowledge and verification sit in one place, not across callers.

Depth belongs to the interface, not the implementation: a deep module can be built from small, swappable parts inside, with internal seams that only its own tests use. Those stay off the interface.

## Red flags

Screen every shape against `references/module-red-flags.md`.

## Deepening

Deepen a cluster of shallow modules by first sorting its dependencies. The category decides how the deepened module is tested across its seam.

1. **In-process**: pure computation, in-memory state, no I/O. Always deepenable: merge the modules and test through the new interface. No adapter.
2. **Local stand-in**: the dependency has a local test double that runs for real (PGLite for Postgres, an in-memory filesystem). Deepenable when the stand-in exists; tests run against it. The seam stays internal, with no port on the external interface.
3. **Remote but owned**: your own services across a network. Define a port at the seam; the deep module owns the logic, the transport is an injected adapter. Tests use an in-memory adapter, production an HTTP, gRPC or queue adapter.
4. **True external**: third-party services you do not control. The module takes the dependency as an injected port; tests pass a mock adapter.

A port needs two adapters that exist now (usually production and test); with one it is indirection. Tests replace, not layer: once tests exist at the deepened interface, delete the old tests on the shallow modules.

## Design it twice

The process (frame, fan out, cross-judge, pick, graft) is `references/coliseum.md`. The terms here: frame the constraints, the dependencies and their category; compare the shapes by depth, locality and seam placement, scoring each separately, and screen each against the red flags. The base is the shape a future maintainer extends most easily without breaking its invariants; graft ideas from the others by hand, naming each graft and its source.
