---
name: automate-repeats
description: "Apply to any non-trivial edit, migration, analysis or check: build the tool that does it or proves it (codemod, script, generator) so a reviewer can rerun it."
metadata:
  group: Process
---
# Automate repeats

- Do one unit by hand to learn the shape. Then write the codemod or script, run it, and diff its result against your hand-made unit. Ten similar edits by hand mean you skipped this.
- An analysis ("which callers still use the old API") is a script whose output you paste, not a list you typed. Keep the script in the merge request or its description.
- Naming this atom as the reason for a decision with no script, codemod or generator in the diff means you did not apply it.
