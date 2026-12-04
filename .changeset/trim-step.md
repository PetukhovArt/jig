---
"jig": minor
---

Every code-changing flow now trims its own diff before the self-review: guards for states the types rule out, `try`/`catch` around code that cannot throw, `any` casts that silence a type error, nesting an early return flattens, options every caller sets the same, one-implementation interfaces, off-style code and changes outside the task go, with the same checks green before and after.
