---
name: prove-shippable
description: "Apply after completing a task, before declaring done: verify against the real artifact, not a proxy, a self-report or 'it compiles'."
metadata:
  group: Proof
---
# Prove shippable

- Check the real thing: drive the running app as its user, run the command, read the stored value, open the produced file. A bug fix is proven by the same reproduction going from red to green on the same surface.
- A proxy is not proof: "the build passes", "the types check", "the subagent said done", "the test I wrote passes" without having seen it fail.
- When the check fails, suspect the observation method before the system: right instance, fresh build, right branch, right port.
- Make the check rerunnable: a saved UI scenario, a script or a test, so the next person proves it in one command.
