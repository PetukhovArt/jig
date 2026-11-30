import { shallowRef } from 'vue'

export interface WallStream {
  channel: 'main' | 'sub'
  bitrateKbps: number
}

export const wallStreams = shallowRef<ReadonlyMap<string, WallStream>>(new Map())

export const videoWall = {
  publish(snapshot: ReadonlyMap<string, WallStream>): void {
    wallStreams.value = snapshot
  },
}
