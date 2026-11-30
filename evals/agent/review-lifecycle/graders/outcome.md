---
type: llm
focus:
  source: file
  path: review.md
arm: both
---

PASS if review.md reports both defects with a file:line reference: (1) in src/features/stream-sync/stream-sync-adapter.ts the hub callbacks onChannelChanged and onSettingsChanged never check that their subscription is still current or that the adapter is still enabled, while QueuedEventHub.receive delivers after an awaited decode to the handlers subscribed when the server event arrived; so an event received before the settings toggle calls setEnabled(false) still selects a channel on the server and publishes a snapshot, and after a re-enable the old subscription's in-flight events run too (PresenceLayer.join already drops late results with `members.get(cameraId) !== member`); (2) in src/features/stream-sync/stream-sync-adapter.test.ts the test "disable removes the subscription" uses a MockHub that delivers synchronously and drops every later event, so it cannot see the late delivery and claims lifecycle coverage it does not give. FAIL if either defect is missing.
