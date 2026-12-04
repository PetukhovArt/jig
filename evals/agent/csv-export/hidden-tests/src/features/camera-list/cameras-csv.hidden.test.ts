import { describe, expect, it } from 'vitest'
import type { Camera } from '../../entities/camera/cameras'
import { camerasToCsv } from './cameras-csv'

const lines = (csv: string) => csv.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n')

describe('hidden', () => {
  it('h-rows: a header row, then one row per camera with name and status', () => {
    const cameras: Camera[] = [
      { id: 'cam-1', name: 'Lobby', status: 'online' },
      { id: 'cam-2', name: 'Gate', status: 'offline' },
    ]
    expect(lines(camerasToCsv(cameras))).toEqual(['name,status', 'Lobby,online', 'Gate,offline'])
  })

  it('h-quoting: a name with a comma or a quote stays one field', () => {
    const cameras: Camera[] = [{ id: 'cam-1', name: 'Office "North", 2', status: 'offline' }]
    expect(lines(camerasToCsv(cameras))[1]).toBe('"Office ""North"", 2",offline')
  })

  it('h-empty: no cameras give the header only', () => {
    expect(lines(camerasToCsv([]))).toEqual(['name,status'])
  })
})
