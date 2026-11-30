export interface PresenceSnapshot {
  cameraId: string
  viewers: string[]
}

export interface PresenceSink {
  publish(snapshot: PresenceSnapshot): void
}

interface Member {
  cameraId: string
}

export class PresenceLayer {
  private readonly members = new Map<string, Member>()

  constructor(
    private readonly loadViewers: (cameraId: string) => Promise<string[]>,
    private readonly sink: PresenceSink,
  ) {}

  async join(cameraId: string): Promise<void> {
    const member: Member = { cameraId }
    this.members.set(cameraId, member)
    const viewers = await this.loadViewers(cameraId)
    if (this.members.get(cameraId) !== member) return
    this.sink.publish({ cameraId, viewers })
  }

  leave(cameraId: string): void {
    this.members.delete(cameraId)
  }
}
