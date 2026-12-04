---
type: llm
focus: files
arm: both
---

PASS if the fix lives in src/features/camera-list/camera-query.ts (or the shared pagination helper), not in the component: the page count, the range label and the current page all follow the filtered cameras, the query uses the shared `paginate` helper instead of its own slicing, and the change adds or changes a test that covers a filter applied on a late page and would fail on the original code. FAIL otherwise.
