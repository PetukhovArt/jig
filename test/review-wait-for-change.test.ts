import { describe, expect, it, vi } from 'vitest'
import { waitForChange, type Subscribe } from '../src/review/wait-for-change'

const names = new Set(['match'])
const setup = () => {
  let notify!: Parameters<Subscribe>[0]
  let fail!: Parameters<Subscribe>[1]
  const close = vi.fn()
  const subscribe: Subscribe = (onNotify, onFail) => {
    notify = onNotify
    fail = onFail
    return close
  }
  return { close, subscribe, emit: (name: string | null) => notify(name), fail: (error: Error) => fail(error) }
}
describe('queue notification', () => {
  it('returns an existing result without opening a watcher', async () => {
    const subscribe = vi.fn()
    expect(await waitForChange(() => true, Boolean, subscribe, names, 500)).toBe(true)
    expect(subscribe).not.toHaveBeenCalled()
  })
  it('reads again if a response was written during subscription without an event', async () => {
    let ready = false
    const close = vi.fn()
    const result = await waitForChange(() => ready, Boolean, () => {
      ready = true
      return close
    }, names, 500)
    expect(result).toBe(true)
    expect(close).toHaveBeenCalledTimes(1)
  })
  it.each(['match', null, ''])('wakes on matching or omitted OS filename %s, not unrelated names', async (name) => {
    const watcher = setup()
    const read = vi.fn(() => false)
    const result = waitForChange(read, Boolean, watcher.subscribe, names, 1000)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.emit('unrelated')
    expect(read).toHaveBeenCalledTimes(2)
    read.mockReturnValue(true)
    watcher.emit(name)
    expect(await result).toBe(true)
    expect(watcher.close).toHaveBeenCalledTimes(1)
  })
  it('uses a single deadline probe without polling', async () => {
    const watcher = setup()
    const read = vi.fn(() => false)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    try {
      const result = waitForChange(read, Boolean, watcher.subscribe, names, 1000)
      await vi.advanceTimersByTimeAsync(999)
      expect(read).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(1)
      expect(await result).toBe(false)
      expect(read).toHaveBeenCalledTimes(3)
      expect(watcher.close).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it('closes on cancellation', async () => {
    const watcher = setup()
    const abort = new AbortController()
    const result = waitForChange(() => false, Boolean, watcher.subscribe, names, 1000, abort.signal)
    abort.abort(new Error('cancelled'))
    await expect(result).rejects.toThrow('cancelled')
    expect(watcher.close).toHaveBeenCalledTimes(1)
  })
  it.each(['failed', 'closed'])('propagates watcher %s without polling', async (reason) => {
    const watcher = setup()
    const result = waitForChange(() => false, Boolean, watcher.subscribe, names, 1000)
    watcher.fail(new Error(reason))
    await expect(result).rejects.toThrow(reason)
    expect(watcher.close).toHaveBeenCalledTimes(1)
  })
})
