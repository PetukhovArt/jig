import { describe, expect, it } from 'vitest'
import { mrStatus } from '../src/mr/status'
import type { Exec } from '../src/review-cycle/exec'
import { createForge } from '../src/review-cycle/forge'

const note = (author: number) => ({ id: author, author: { id: author }, system: false, resolvable: true, resolved: false, created_at: '2026-12-01T10:00:00Z', body: 'x' })

const glab: Record<string, unknown> = {
  user: { id: 1 },
  'projects/:fullpath/merge_requests?state=opened&author_id=1&per_page=100': [{ iid: 7 }, { iid: 8 }],
  'projects/:fullpath/merge_requests/7': { iid: 7, title: 'A', has_conflicts: true, head_pipeline: { status: 'failed' }, target_branch: 'main' },
  'projects/:fullpath/merge_requests/8': { iid: 8, title: 'B', has_conflicts: false, head_pipeline: { status: 'running' }, target_branch: 'main' },
  'projects/:fullpath/merge_requests/7/discussions?per_page=100': [{ id: 't1', notes: [note(2)] }],
  'projects/:fullpath/merge_requests/8/discussions?per_page=100': [{ id: 't2', notes: [note(2), note(1)] }],
}

const fakeGlab: Exec = (_command, args) => {
  const body = glab[args[1] ?? '']
  return body === undefined ? { code: 1, stdout: '', stderr: `404 ${args[1]}` } : { code: 0, stdout: JSON.stringify(body), stderr: '' }
}

describe('jig mr status', () => {
  it('lists blockers in order and whose turn it is, telling a running pipeline from a failed one', () => {
    const [own, waiting] = mrStatus(createForge('gitlab', fakeGlab, '.'))
    expect(own?.blockers).toEqual([{ kind: 'conflict' }, { kind: 'threads', ids: ['t1'] }, { kind: 'ci-failing' }])
    expect(own?.next).toBe('you')
    expect(waiting?.blockers).toEqual([{ kind: 'ci-pending' }])
    expect(waiting?.threadsForReviewer).toEqual(['t2'])
    expect(waiting?.next).toBe('ci')
  })
})
