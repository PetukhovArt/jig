import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { handBack, mrStatus } from '../src/mr/status'
import { scriptAdapter } from '../src/review-cycle/adapter'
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

const roots: string[] = []
const repoAt = () => {
  const mainRoot = mkdtempSync(join(tmpdir(), 'jig-mr-'))
  roots.push(mainRoot)
  writeFileSync(join(mainRoot, 'adapter.mjs'), '')
  return { mainRoot, remote: '', worktreesDir: '..', forge: createForge('gitlab', fakeGlab, mainRoot) }
}

const adapterAnswering = (mainRoot: string, answers: Record<string, string>) =>
  scriptAdapter(
    join(mainRoot, 'adapter.mjs'),
    (_command, args) => {
      const answer = answers[args.slice(1).join(' ')]
      return answer === undefined ? { code: 2, stdout: '', stderr: 'usage' } : { code: 0, stdout: answer, stderr: '' }
    },
    mainRoot,
  )

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('jig mr status', () => {
  it('lists blockers in order and whose turn it is, telling a running pipeline from a failed one', () => {
    const repo = repoAt()
    const [own, waiting] = mrStatus(repo, adapterAnswering(repo.mainRoot, {}))
    expect(own?.blockers).toEqual([{ kind: 'conflict' }, { kind: 'threads', ids: ['t1'] }, { kind: 'ci-failing' }])
    expect(own?.next).toBe('you')
    expect(waiting?.blockers).toEqual([{ kind: 'ci-pending' }])
    expect(waiting?.threadsForReviewer).toEqual(['t2'])
    expect(waiting?.next).toBe('ci')
  })

  it('marks the merge requests the team returned to the author, and none when the adapter has no author side', () => {
    const repo = repoAt()
    const queue = `ROW\tPROJ-5\t${repo.mainRoot}\t7\tfeat\tfalse\tpending\thttps://x/7\n`
    const [returned, other] = mrStatus(repo, adapterAnswering(repo.mainRoot, { 'author-queue': queue }))
    expect(returned).toMatchObject({ iid: 7, refs: 'PROJ-5', returned: true, rounds: 0 })
    expect(other).toMatchObject({ iid: 8, refs: '!8', returned: false })
    expect(mrStatus(repo, adapterAnswering(repo.mainRoot, {}))[0]?.returned).toBeNull()
  })

  it('hands a merge request back through the adapter, counts the rounds, and says so when handback is not configured', () => {
    const repo = repoAt()
    const handedBack = adapterAnswering(repo.mainRoot, { 'handback !7': '!7 -> In review\n' })
    expect(handBack(repo, handedBack, 7)).toEqual({ configured: true, lines: ['!7 -> In review', 'round 1 of 3: !7 may come back 2 more time(s)'], round: 1, maxRounds: 3 })
    const unconfigured = handBack(repo, adapterAnswering(repo.mainRoot, {}), 7)
    expect(unconfigured.configured).toBe(false)
    expect(unconfigured.lines[0]).toMatch(/^handback is not configured: the process adapter .* has no handback op/)
    expect(handBack(repo, handedBack, 7).lines.at(-1)).toBe('round 3 of 3: if !7 comes back again, stop and ask the person instead of fixing')
    expect(mrStatus(repo, handedBack)[0]?.rounds).toBe(3)
  })
})
