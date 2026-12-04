import { computed, ref } from 'vue'
import type { Camera, CameraStatus } from '../../entities/camera/cameras'
import { pageCount } from '../../shared/lib/paginate'

export type StatusFilter = CameraStatus | 'all'

export interface CameraView {
  items: Camera[]
  page: number
  pageCount: number
  label: string
}

export const rangeLabel = (page: number, pageSize: number, total: number): string => {
  const first = (page - 1) * pageSize + 1
  const last = page * pageSize
  return `Showing ${first}–${last} of ${total}`
}

export const createCameraQuery = (source: readonly Camera[], pageSize: number) => {
  const status = ref<StatusFilter>('all')
  const search = ref('')
  const page = ref(1)

  const filtered = computed(() =>
    source.filter((camera) => (status.value === 'all' || camera.status === status.value) && camera.name.toLowerCase().includes(search.value.toLowerCase())),
  )

  const view = computed<CameraView>(() => {
    const start = (page.value - 1) * pageSize
    return {
      items: filtered.value.slice(start, start + pageSize),
      page: page.value,
      pageCount: pageCount(source.length, pageSize),
      label: rangeLabel(page.value, pageSize, source.length),
    }
  })

  return {
    status,
    search,
    page,
    view,
    setStatus: (next: StatusFilter) => {
      status.value = next
    },
    setSearch: (next: string) => {
      search.value = next
    },
    next: () => {
      page.value += 1
    },
    prev: () => {
      page.value = Math.max(1, page.value - 1)
    },
  }
}
