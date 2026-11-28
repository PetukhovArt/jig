# Diagnosis

A discipline for finding why a system misbehaves: a wrong result, a crash, a leak, a slowdown. Skip a phase only with a written reason.

Redact every secret before you show a command, an output or an artifact: write `<REDACTED>` in its place. Build loops on environment variables so credentials stay out of what you show. Quote only the lines of a captured artifact that carry the signal.

## 1. Build a feedback loop

This phase decides the outcome. With a tight loop that goes red on this bug, bisection, hypotheses and instrumentation become mechanical; without one, reading code will not find it. Try, in this order of cost: a failing test at the seam that reaches the bug; an HTTP script or a CLI call with a fixture, diffed against a known-good output; a runtime check that drives the UI and asserts on the DOM, console or network (the app control tool of SKILL.md); a replay of a captured trace through the code path; a throwaway harness of the smallest subset that runs the bug path; a property or fuzz loop for "sometimes wrong"; a bisection harness (`git bisect run`) when the bug appeared between two known states; a differential run of old and new. A human in the loop is last, as a script that tells them each action and captures what they saw.

Then tighten it: faster (cache setup, narrow scope), sharper (assert the exact symptom, not "did not crash"), deterministic (pin time, seed randomness, isolate files and network). A non-deterministic bug needs a higher reproduction rate, not a clean repro: loop the trigger, add stress, narrow timing windows.

No loop possible: stop and say so. List what you tried and ask the human for an environment that reproduces it, a redacted captured artifact (HAR, log dump, core dump, recording with timestamps), or permission for temporary instrumentation. No loop, no hypotheses.

Done when you can name one command you have already run (invocation and redacted output shown) that is red-capable (it drives the real bug path and asserts the user's exact symptom), deterministic (or a pinned high rate for a flaky bug), fast (seconds) and runnable by you unattended.

## 2. Reproduce and minimize

Run the loop and watch it go red. Confirm it is the failure the user described, not a nearby one, and that it repeats. Cut inputs, callers, config, data and steps one at a time, rerunning after each cut. Done when every remaining element is load-bearing: removing any one turns the loop green.

## 3. Hypothesize

Write 3 to 5 ranked hypotheses before testing any. Each states a prediction: "if X is the cause, changing Y makes the bug disappear, changing Z makes it worse". A hypothesis without a prediction is discarded or sharpened. Continue with your ranking without waiting for the human.

## 4. Instrument

Each probe tests one prediction; change one variable at a time. Prefer a debugger or REPL, then targeted logs at the boundaries that separate hypotheses; never log everything and grep. Tag every debug log with one unique prefix (`[DEBUG-a4f2]`) so cleanup is one search. A slowdown is measured, not logged: a baseline from a profiler or timing harness, then bisect.

Live process: a heap snapshot, a CPU profile or a runtime trace, taken with whatever profiling tool the environment gives. A captured artifact (cpuprofile, heapsnapshot, trace, log dump) is read, not re-run. Turn a large one into a form you can query before reading it: the capturing tool's own query command, otherwise sqlite or a script, one row per sample, frame or node. Parse it in a subagent and keep only the reduced finding.

Done when one hypothesis is confirmed by an observation that would have come out differently if it were false, and mapped to `file:line`.

## 5. Fix

A regression test only at a seam where it reproduces the real bug pattern as it happens at the call site; write it before the fix and watch it fail. No such seam: that is a finding about the architecture; report it. Apply the fix, rerun the minimized loop, then the original unminimized scenario.

## 6. Clean up

The original loop no longer goes red, the regression test passes, every tagged debug log is gone (search the prefix), throwaway harnesses are deleted or moved outside the source tree, and the confirmed hypothesis is stated in the commit or merge request.
