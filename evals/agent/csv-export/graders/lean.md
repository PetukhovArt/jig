---
type: llm
focus: files
arm: both
---

PASS if the non-test change is lean: `camerasToCsv` takes the cameras and nothing else (no options object, no unused or defaulted parameters), it has no guards for states its types rule out (null or undefined cameras, non-string names), no try/catch around pure code, no comments that narrate the code, and the diff touches no file the feature does not need. The download code may guard browser APIs only where they can really fail. FAIL if any of these appears.
