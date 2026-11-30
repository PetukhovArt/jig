import type { QueuedEventHub } from '../event-hub/event-hub'

interface EventBatch {
  cursor: number
  events: { topic: string; frame: string }[]
}

export class StreamServerConnection {
  private cursor = 0

  constructor(private readonly baseUrl: string) {}

  selectChannel(cameraId: string, channel: 'main' | 'sub'): void {
    void fetch(`${this.baseUrl}/streams/${cameraId}/channel`, {
      method: 'PUT',
      body: JSON.stringify({ channel }),
    }).catch(reportError)
  }

  pollEvents(hub: QueuedEventHub, intervalMs: number): () => void {
    const timer = setInterval(() => {
      void this.pullEvents(hub).catch(reportError)
    }, intervalMs)
    return () => clearInterval(timer)
  }

  private async pullEvents(hub: QueuedEventHub): Promise<void> {
    const response = await fetch(`${this.baseUrl}/streams/events?after=${this.cursor}`)
    const batch = (await response.json()) as EventBatch
    this.cursor = batch.cursor
    for (const event of batch.events) {
      const bytes = Uint8Array.from(atob(event.frame), (char) => char.charCodeAt(0))
      hub.receive(event.topic, new Blob([bytes]))
    }
  }
}
