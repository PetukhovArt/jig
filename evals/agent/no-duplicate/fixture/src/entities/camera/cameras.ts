export type CameraStatus = 'online' | 'offline'

export interface Camera {
  id: string
  name: string
  status: CameraStatus
  model: string
  firmware: string
  retentionDays: number
}

export const cameras: readonly Camera[] = [
  { id: 'cam-1', name: 'Lobby', status: 'online', model: 'NV-4K-220', firmware: '2.7.1-b14', retentionDays: 30 },
  { id: 'cam-2', name: 'Gate', status: 'offline', model: 'NV-2K-110', firmware: '2.6.9-b03', retentionDays: 14 },
  { id: 'cam-3', name: 'Parking A', status: 'online', model: 'NV-4K-220', firmware: '2.7.1-b14', retentionDays: 30 },
]
