import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { git } from '../src/core/git'
import { ReviewHandoff, reviewPayload } from '../src/review/handoff'

const dirs: string[] = []
const plugin = resolve(import.meta.dirname, '..')
const reviewerId = 'independent-reviewer'
const report = {
  status: 'done', summary: 'Reviewed the pinned diff', evidence: ['Read changed code and callers'],
  notChecked: [], decisions: [], questions: [], verdict: 'clean', actOn: [], consider: [],
}

const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'jig-review-handoff-'))
  dirs.push(root)
  const run = (...args: string[]) => {
    const result = git(args, root)
    if (!result.ok) throw new Error(result.stderr)
    return result.stdout.trim()
  }
  run('init', '--quiet')
  run('config', 'user.email', 'test@example.invalid')
  run('config', 'user.name', 'test')
  run('commit', '--quiet', '--allow-empty', '-m', 'base')
  const base = run('rev-parse', 'HEAD')
  writeFileSync(join(root, 'a.ts'), 'export const a = 1\n')
  run('add', 'a.ts')
  run('commit', '--quiet', '-m', 'candidate')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const queue = new ReviewHandoff(root, plugin, reviewerId, publicKey)
  const signature = (id: string, token: string, body: unknown) => sign(null, reviewPayload(id, reviewerId, token, body), privateKey).toString('base64url')
  return { root, run, base, queue, publicKey, signature }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('factory pre-review handoff', () => {
  it('creates one durable id per run and exact diff; a second reviewer cannot claim it', () => {
    const { queue, root, base, publicKey, signature } = fixture()
    const first = queue.request('factory-run-a', base)
    expect(queue.request('factory-run-a', base)).toEqual(first)
    const restarted = new ReviewHandoff(root, plugin, reviewerId, publicKey)
    expect(restarted.list()).toEqual([expect.objectContaining({ id: first.id, state: 'pending', reviewerId })])
    const claim = restarted.claim(first.id)
    expect(restarted.status(first.id).state).toBe('running')
    expect(() => queue.claim(first.id)).toThrow('already claimed')
    const proof = signature(first.id, claim.token, report)
    expect(() => queue.complete(first.id, 'wrong-token', report, proof)).toThrow('claim')
    const badReport = { ...report, actOn: ['a.ts:1: fix'] }
    expect(() => queue.complete(first.id, claim.token, badReport, signature(first.id, claim.token, badReport))).toThrow('actOn')
    const incomplete = { ...report, notChecked: ['changed callback'] }
    expect(() => queue.complete(first.id, claim.token, incomplete, signature(first.id, claim.token, incomplete))).toThrow('omit checks')
    expect(() => queue.complete(first.id, claim.token, { ...report, summary: 'changed' }, proof)).toThrow('signature')
    expect(queue.complete(first.id, claim.token, report, proof)).toEqual(report)
    expect(restarted.status(first.id)).toMatchObject({ state: 'completed', report })
  })

  it('does not consume a completed verdict after HEAD or the candidate tree changes', () => {
    const { queue, root, base, run, signature } = fixture()
    const first = queue.request('factory-run-a', base)
    const claim = queue.claim(first.id)
    queue.complete(first.id, claim.token, report, signature(first.id, claim.token, report))
    writeFileSync(join(root, 'a.ts'), 'export const a = 2\n')
    expect(queue.status(first.id).state).toBe('stale')
    run('add', 'a.ts')
    run('commit', '--quiet', '-m', 'fix')
    expect(queue.status(first.id).state).toBe('stale')
    expect(queue.request('factory-run-a', base).id).not.toBe(first.id)
  })

  it('refuses to queue an uncommitted candidate or accept a stale claim', () => {
    const { queue, root, base, run, signature } = fixture()
    writeFileSync(join(root, 'b.ts'), 'export const b = 1\n')
    expect(() => queue.request('factory-run-a', base)).toThrow('commit the candidate')
    run('add', 'b.ts')
    run('commit', '--quiet', '-m', 'candidate')
    const req = queue.request('factory-run-a', base)
    const claim = queue.claim(req.id)
    run('commit', '--quiet', '--allow-empty', '-m', 'next HEAD')
    expect(() => queue.complete(req.id, claim.token, report, signature(req.id, claim.token, report))).toThrow('stale')
  })

  it('does not trust a clean verdict written directly into the queue', () => {
    const { root, queue, base } = fixture()
    const req = queue.request('factory-run-a', base)
    queue.claim(req.id)
    writeFileSync(join(root, '.git/jig-review-handoff', `${req.id}.response.json`), JSON.stringify({ report, signature: 'unsigned' }))
    expect(() => queue.status(req.id)).toThrow('signature')
  })

  it('keeps handoffs out of Git staging and reads all candidate changes', () => {
    const { root, queue, base, run } = fixture()
    const req = queue.request('factory-run-a', base)
    queue.claim(req.id)
    run('add', '-A')
    expect(run('status', '--short')).toBe('')
    const oldQueue = join(root, '.jig/runs/review-handoff')
    mkdirSync(oldQueue, { recursive: true })
    writeFileSync(join(oldQueue, 'module.ts'), 'export const changed = true\n')
    expect(queue.status(req.id).state).toBe('stale')
  })

  it('only serves requests from the coordinator the worker looked up', () => {
    const { queue, base, signature } = fixture()
    const first = queue.request('run-with-old-key', base)
    const second = queue.request('run-with-new-key', base)
    expect(queue.list('run-with-old-key').map((entry) => entry.id)).toEqual([first.id])
    expect(() => queue.claim(second.id, 'run-with-old-key')).toThrow('different coordinator')
    const claim = queue.claim(first.id, 'run-with-old-key')
    const proof = signature(first.id, claim.token, report)
    expect(() => queue.complete(first.id, claim.token, report, proof, 'run-with-new-key')).toThrow('different coordinator')
    queue.complete(first.id, claim.token, report, proof, 'run-with-old-key')
    expect(queue.status(first.id, 'run-with-old-key').state).toBe('completed')
  })

  it('binds requests and signatures to the exact reviewer identity even when a key is shared', () => {
    const { queue, root, base, publicKey, signature } = fixture()
    const other = new ReviewHandoff(root, plugin, 'another-reviewer', publicKey)
    const first = queue.request('factory-run-a', base)
    const second = other.request('factory-run-a', base)
    expect(first.id).not.toBe(second.id)
    expect(queue.list().map((entry) => entry.id)).toEqual([first.id])
    expect(other.list().map((entry) => entry.id)).toEqual([second.id])
    expect(() => other.claim(first.id)).toThrow('different reviewer')
    const claim = other.claim(second.id)
    expect(() => other.complete(second.id, claim.token, report, signature(second.id, claim.token, report))).toThrow('signature')
  })

  it('isolates linked worktrees even when they have the same head and run id', () => {
    const { queue, base, run, publicKey } = fixture()
    const folder = mkdtempSync(join(tmpdir(), 'jig-review-handoff-pair-'))
    dirs.push(folder)
    const linked = join(folder, 'linked')
    run('worktree', 'add', '--detach', linked, 'HEAD')
    const other = new ReviewHandoff(linked, plugin, reviewerId, publicKey)
    const pending = queue.request('factory-run-a', base)
    expect(other.list()).toEqual([])
    expect(other.request('factory-run-a', base).id).toBe(pending.id)
    queue.claim(pending.id)
    expect(other.status(pending.id).state).toBe('pending')
    expect(git(['status', '--short'], linked).stdout.trim()).toBe('')
  })

  it('surfaces an expired claim as blocked, not another automatically started review', () => {
    const { root, publicKey, base } = fixture()
    let ms = 100
    const queue = new ReviewHandoff(root, plugin, reviewerId, publicKey, () => ms)
    const req = queue.request('factory-run-a', base)
    const active = queue.claim(req.id)
    ms = active.expiresAt + 1
    expect(queue.status(req.id).state).toBe('blocked')
    expect(() => queue.claim(req.id)).toThrow('blocked')
  })
})

describe('event-driven wait', () => {
  it('wakes before the deadline on a real filesystem receipt', async () => {
    const { queue, base, signature } = fixture()
    const req = queue.request('factory-run-a', base)
    const claim = queue.claim(req.id)
    // Abort the wait well before its deadline so only an OS notification can pass.
    const wait = queue.wait(req.id, 60_000, req.run, base, AbortSignal.timeout(10_000))
    setImmediate(() => queue.complete(req.id, claim.token, report, signature(req.id, claim.token, report)))
    expect(await wait).toMatchObject({ state: 'completed', report })
  }, 20_000)

  it.each(['dirty', 'head', 'base'])('rejects a signed receipt after changing the %s', async (change) => {
    const { queue, base, run, root, signature } = fixture()
    run('branch', 'target', base)
    const req = queue.request('factory-run-a', 'target')
    const claim = queue.claim(req.id)
    queue.complete(req.id, claim.token, report, signature(req.id, claim.token, report))
    if (change === 'dirty') writeFileSync(join(root, 'a.ts'), 'dirty')
    if (change === 'head') run('commit', '--quiet', '--allow-empty', '-m', 'new HEAD')
    if (change === 'base') run('branch', '-f', 'target', 'HEAD')
    await expect(queue.wait(req.id, 1000, req.run, 'target')).resolves.toMatchObject({ state: 'stale' })
  })

  it('does not trust an invalid receipt already present', async () => {
    const { root, queue, base } = fixture()
    const req = queue.request('factory-run-a', base)
    queue.claim(req.id)
    writeFileSync(join(root, '.git/jig-review-handoff', `${req.id}.response.json`), JSON.stringify({ report, signature: 'unsigned' }))
    await expect(queue.wait(req.id, 1000, req.run, base)).rejects.toThrow('signature')
  })
})
