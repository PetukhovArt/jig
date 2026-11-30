import { describe, expect, it, vi } from 'vitest'
import type { EventHub, Unsubscribe } from '../../shared/event-hub/event-hub'
import { StreamSyncAdapter } from './stream-sync-adapter'

class MockHub implements EventHub {
  private readonly handlers = new Map<string, Set<(payload: unknown) => void>>()

  subscribe<T>(topic: string, handler: (payload: T) => void): Unsubscribe {
    const set = this.handlers.get(topic) ?? new Set()
    this.handlers.set(topic, set)
    const entry = handler as (payload: unknown) => void
    set.add(entry)
    return () => {
      set.delete(entry)
    }
  }

  emit(topic: string, payload: unknown): void {
    for (const handler of this.handlers.get(topic) ?? []) handler(payload)
  }
}

function setup() {
  const hub = new MockHub()
  const server = { selectChannel: vi.fn() }
  const sink = { publish: vi.fn() }
  const adapter = new StreamSyncAdapter(hub, server, sink)
  return { hub, server, sink, adapter }
}

describe('StreamSyncAdapter', () => {
  it('selects the new channel on the server and publishes the snapshot', () => {
    const { hub, server, sink, adapter } = setup()
    adapter.setEnabled(true)
    hub.emit('channel-changed', { cameraId: 'cam-1', channel: 'sub' })
    expect(server.selectChannel).toHaveBeenCalledWith('cam-1', 'sub')
    expect(sink.publish).toHaveBeenCalledTimes(1)
  })

  it('disable removes the subscription', () => {
    const { hub, server, sink, adapter } = setup()
    adapter.setEnabled(true)
    adapter.setEnabled(false)
    hub.emit('channel-changed', { cameraId: 'cam-1', channel: 'sub' })
    hub.emit('settings-changed', { cameraId: 'cam-1', bitrateKbps: 2048 })
    expect(server.selectChannel).not.toHaveBeenCalled()
    expect(sink.publish).not.toHaveBeenCalled()
  })
})
