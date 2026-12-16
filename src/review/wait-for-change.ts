import { watch } from 'node:fs'

export type Subscribe = (notify: (filename: string | null) => void, fail: (error: Error) => void) => () => void

export const watchDirectory = (directory: string): Subscribe => (notify, fail) => {
  const watcher = watch(directory, { encoding: 'utf8' }, (_, filename) => notify(filename))
  watcher.on('error', fail)
  watcher.on('close', () => fail(new Error('review queue watcher closed')))
  return () => watcher.close()
}

export const waitForChange = async <T>(
  read: () => T,
  isDone: (value: T) => boolean,
  subscribe: Subscribe,
  filenames: ReadonlySet<string>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> => {
  const deadline = performance.now() + timeoutMs
  signal?.throwIfAborted()
  const initial = read()
  if (isDone(initial) || performance.now() >= deadline) return initial
  return new Promise<T>((resolve, reject) => {
    let settled = false
    let close: (() => void) | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const finish = (settle: () => void) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      close?.()
      settle()
    }
    const fail = (error: unknown) => finish(() => reject(error))
    const abort = () => fail(signal?.reason)
    const probe = (final = false) => {
      if (settled) return
      try {
        signal?.throwIfAborted()
        const value = read()
        if (isDone(value) || final) finish(() => resolve(value))
      } catch (error) {
        fail(error)
      }
    }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      signal?.throwIfAborted()
      close = subscribe((name) => {
        if (!name || filenames.has(name)) probe()
      }, fail)
      if (settled) {
        close()
        return
      }
      // Close the read/subscribe race before waiting for another event.
      probe()
      if (!settled) timer = setTimeout(() => probe(true), Math.max(0, deadline - performance.now()))
    } catch (error) {
      fail(error)
    }
  })
}
