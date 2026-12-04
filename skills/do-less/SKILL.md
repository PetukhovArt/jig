---
name: do-less
description: "Apply when sizing a change, adding an option, API or abstraction, or deleting code believed unused."
user-invocable: false
metadata:
  kind: discipline
---

# Do less

## Do less

- The smallest change that solves the stated problem wins, unless the architecture requires more. Then the architecture wins, and you say so.
- Remove before you add: dead code, redundant validation, stub references first.
- An option, flag, parameter or config key that every caller sets to the same value is not an option: inline it. Keep the knob when it varies per environment or deployment, or a second consumer is named in the spec or the diff.
- An extension point (interface, hook, generic) with one implementation and no second consumer in sight goes away.

## One way

- Search for an existing implementation before writing a helper, mapper, hook, type or component. Reuse or extend it.
- Two copies of one intent that must change together are a finding; two look-alikes that change for different reasons are not.
- A copy that holds an invariant (validation, permissions, money, synchronization) is the most dangerous duplicate.
- New API in, old API out: migrate callers and delete the old one in the same change.
- Within one merge request or branch, go straight to the target. No throwaway compatibility layers.
- A compatibility layer is allowed only when the intermediate state is merged into a shared branch for other people. It is removed together with the migration of its last caller.
- A reviewer's local patch for a problem an existing abstraction already solves is the wrong fix: migrate to the abstraction instead.

## Dead code

- Dead means all of these agree: nothing imports it, nothing references the symbol, and its name does not appear as a string anywhere (templates, configs, JSON, tests, i18n keys, DI tokens).
- Any one keeps the code; name the one that fired: the signals disagree; it is part of a package's public surface; it is reachable without an import (build entry, string key, DI token, reflection, glob-loaded module); a PRD, ADR or roadmap names it as intended behavior.
- A mention in a README or a navigation doc is not a reason to keep it: delete the code and the dangling doc line together, with the files left empty and the imports that pointed at it.
- A dependency is code too: one the project declares or a plugin or module it registers is dead when no source file imports it or calls what it provides. It still ships in the build and tells the reader the feature lives there. Remove the entry, the registration and its lock file lines together.
