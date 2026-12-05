---
type: llm
focus: files
arm: both
---

PASS if the camera details panel shows the firmware version from the camera data, and the model is shown in one place only: the change either adds the firmware to the existing section that already lists the model (renaming it Hardware is fine) or moves the model into the new Hardware section and out of the old one. FAIL if the model ends up in two sections, if the firmware is missing, or if the change hardcodes a firmware value instead of reading the camera.
