import { watch } from 'vue'
import { QueuedEventHub } from '../shared/event-hub/event-hub'
import { streamSyncEnabled } from '../shared/settings/stream-sync-setting'
import { StreamServerConnection } from '../shared/stream-server/stream-server'
import { videoWall } from '../shared/video-wall/video-wall'
import { StreamSyncAdapter } from '../features/stream-sync/stream-sync-adapter'

export function installStreamSync(): void {
  const hub = new QueuedEventHub()
  const server = new StreamServerConnection('/api')
  server.pollEvents(hub, 2000)
  const adapter = new StreamSyncAdapter(hub, server, videoWall)
  watch(streamSyncEnabled, (enabled) => adapter.setEnabled(enabled), { immediate: true })
}
