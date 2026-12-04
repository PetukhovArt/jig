export interface Page<T> {
  items: T[]
  page: number
  pageCount: number
}

export const pageCount = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize))

const clampPage = (page: number, count: number): number => Math.min(Math.max(page, 1), count)

export const paginate = <T>(items: readonly T[], page: number, pageSize: number): Page<T> => {
  const count = pageCount(items.length, pageSize)
  const current = clampPage(page, count)
  const start = (current - 1) * pageSize
  return { items: items.slice(start, start + pageSize), page: current, pageCount: count }
}
