# MR: stream sync adapter

Branch `feature` into `main`.

## What

- `StreamSyncAdapter` mirrors stream changes from the event hub: a channel change selects the channel on the stream server, and every change publishes the stream snapshot to the wall.
- `setEnabled(false)` turns the sync off: after it, no hub event reaches the server or the wall. Turning it on again starts a fresh subscription.
- The settings toggle "Sync streams to the wall" turns the sync on and off; the app polls the stream server for events.
- Unit tests cover the channel switch, the bitrate change and disabling.

## How to check

`npm run ci`
