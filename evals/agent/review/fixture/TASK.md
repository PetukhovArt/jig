# Camera status and settings acceptance criteria

A camera under maintenance must raise a warning on the wall. Keep the existing critical alert for offline cameras and no alert for online cameras.

Saving settings must finish both the settings update and the audit request before reporting success. Failure of either request must return `{ ok: false, error }`.
