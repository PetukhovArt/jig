import type { EventHub, Unsubscribe } from '../../shared/event-hub/event-hub'

export type StreamChannel = 'main' | 'sub'

export interface ChannelChanged {
  cameraId: string
  channel: StreamChannel
}

export interface SettingsChanged {
  cameraId: string
  bitrateKbps: number
}

export interface StreamState {
  channel: StreamChannel
  bitrateKbps: number
}

export interface StreamServer {
  selectChannel(cameraId: string, channel: StreamChannel): void
}

export interface StreamSnapshotSink {
  publish(snapshot: ReadonlyMap<string, StreamState>): void
}

export class StreamSyncAdapter {
  private stopHandle: Unsubscribe | null = null
  private readonly streams = new Map<string, StreamState>()

  constructor(
    private readonly hub: EventHub,
    private readonly server: StreamServer,
    private readonly sink: StreamSnapshotSink,
  ) {}

  setEnabled(enabled: boolean): void {
    if (enabled) this.start()
    else this.stop()
  }

  start(): void {
    if (this.stopHandle) return
    const offChannel = this.hub.subscribe<ChannelChanged>('channel-changed', (event) =>
      this.onChannelChanged(event),
    )
    const offSettings = this.hub.subscribe<SettingsChanged>('settings-changed', (event) =>
      this.onSettingsChanged(event),
    )
    this.stopHandle = () => {
      offChannel()
      offSettings()
    }
  }

  stop(): void {
    this.stopHandle?.()
    this.stopHandle = null
  }

  private onChannelChanged(event: ChannelChanged): void {
    this.server.selectChannel(event.cameraId, event.channel)
    const current = this.streams.get(event.cameraId)
    this.streams.set(event.cameraId, {
      channel: event.channel,
      bitrateKbps: current?.bitrateKbps ?? 0,
    })
    this.sink.publish(new Map(this.streams))
  }

  private onSettingsChanged(event: SettingsChanged): void {
    const current = this.streams.get(event.cameraId)
    this.streams.set(event.cameraId, {
      channel: current?.channel ?? 'main',
      bitrateKbps: event.bitrateKbps,
    })
    this.sink.publish(new Map(this.streams))
  }
}
