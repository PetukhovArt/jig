import { describe, expect, it } from 'vitest'
import { cameras } from '../../entities/camera/cameras'
import { createCameraQuery } from './camera-query'

const names = (query: ReturnType<typeof createCameraQuery>) => query.view.value.items.map((camera) => camera.name)

describe('hidden', () => {
  it('h-last-page: the last page of the full list shows the remaining cameras and a true range', () => {
    const query = createCameraQuery(cameras, 5)
    query.next()
    query.next()
    expect(query.view.value.page).toBe(3)
    expect(names(query)).toEqual(['Canteen', 'Back door'])
    expect(query.view.value.pageCount).toBe(3)
    expect(query.view.value.label).toBe('Showing 11–12 of 12')
  })

  it('h-filter-from-late-page: a filter applied on a late page lands on a page that has cameras', () => {
    const query = createCameraQuery(cameras, 5)
    query.next()
    query.next()
    query.setStatus('offline')
    expect(query.view.value.items).toHaveLength(4)
    expect(query.view.value.page).toBe(1)
    expect(query.view.value.pageCount).toBe(1)
    expect(query.view.value.label).toBe('Showing 1–4 of 4')
  })

  it('h-filtered-counts: page count and range follow the filtered cameras', () => {
    const query = createCameraQuery(cameras, 5)
    query.setStatus('online')
    query.next()
    expect(query.view.value.pageCount).toBe(2)
    expect(query.view.value.items).toHaveLength(3)
    expect(query.view.value.label).toBe('Showing 6–8 of 8')
    query.next()
    expect(query.view.value.page).toBe(2)
  })

  it('h-no-match: a search with no match shows no cameras and no false range', () => {
    const query = createCameraQuery(cameras, 5)
    query.next()
    query.setSearch('zzz')
    expect(query.view.value.items).toEqual([])
    expect(query.view.value.page).toBe(1)
    expect(query.view.value.pageCount).toBe(1)
    expect(query.view.value.label).toContain('of 0')
    expect(query.view.value.label).not.toContain('1–5')
    query.setSearch('parking')
    expect(names(query)).toEqual(['Parking A', 'Parking B'])
  })
})
