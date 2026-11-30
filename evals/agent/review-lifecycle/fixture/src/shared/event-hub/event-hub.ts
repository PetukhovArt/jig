export type Unsubscribe = () => void

export interface EventHub {
  subscribe<T>(topic: string, handler: (payload: T) => void): Unsubscribe
}

type Handler = (payload: unknown) => void

export class QueuedEventHub implements EventHub {
  private readonly handlers = new Map<string, Set<Handler>>()
  private delivery: Promise<void> = Promise.resolve()

  subscribe<T>(topic: string, handler: (payload: T) => void): Unsubscribe {
    const set = this.handlers.get(topic) ?? new Set<Handler>()
    this.handlers.set(topic, set)
    const entry = handler as Handler
    set.add(entry)
    return () => {
      set.delete(entry)
    }
  }

  receive(topic: string, frame: Blob): void {
    const subscribedAtReceive = [...(this.handlers.get(topic) ?? [])]
    this.delivery = this.delivery
      .then(async () => {
        const payload = await decodeFrame(frame)
        for (const handler of subscribedAtReceive) handler(payload)
      })
      .catch(reportError)
  }
}

async function decodeFrame(frame: Blob): Promise<unknown> {
  const inflated = frame.stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(inflated).json()
}
