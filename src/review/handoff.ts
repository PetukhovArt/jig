import { createHash, randomBytes, verify, type KeyObject } from 'node:crypto'
import { linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { git } from '../core/git'
import { SchemaChecker } from '../core/json-schema'
import { waitForChange, watchDirectory } from './wait-for-change'
import { reportSchemaFile } from '../hook/agent-report'

const STAGE = 'pre-review'
const DIR = 'jig-review-handoff'
const ID = /^[a-f0-9]{64}$/
const SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const RUN = /^[A-Za-z0-9][A-Za-z0-9._/#:-]{0,199}$/
export const validReviewerId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)
const MAX_RECORD = 256 * 1024
const CLAIM_MS = 30 * 60 * 1000

export interface ReviewRequest {
  id: string
  run: string
  reviewerId: string
  stage: typeof STAGE
  base: string
  head: string
  createdAt: number
}

interface Claim {
  token: string
  expiresAt: number
}

interface ReviewResponse {
  report: unknown
  signature: string
}

export type ReviewState = ReviewRequest & (
  | { state: 'pending' | 'stale' | 'blocked' }
  | { state: 'running'; expiresAt: number }
  | { state: 'completed'; report: unknown }
)

const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code

const read = <T>(path: string): T | undefined => {
  try {
    const info = lstatSync(path)
    if (!info.isFile() || info.size > MAX_RECORD) throw new Error('invalid review handoff record')
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined
    throw error
  }
}

const putOnce = (path: string, value: unknown): boolean => {
  const contents = JSON.stringify(value)
  if (Buffer.byteLength(contents) > MAX_RECORD) throw new Error('review handoff record is too large')
  const temporary = `${path}.${randomBytes(12).toString('hex')}.tmp`
  writeFileSync(temporary, contents, { flag: 'wx', mode: 0o600 })
  try {
    linkSync(temporary, path)
    return true
  } catch (error) {
    if (errorCode(error) === 'EEXIST') return false
    throw error
  } finally {
    unlinkSync(temporary)
  }
}

const requestId = (run: string, reviewerId: string, base: string, head: string): string =>
  createHash('sha256').update(JSON.stringify([run, STAGE, reviewerId, base, head])).digest('hex')

export const reviewPayload = (id: string, reviewerId: string, claim: string, report: unknown): Buffer =>
  Buffer.from(JSON.stringify(['jig/factory/external-review/v1', id, reviewerId, claim, report]), 'utf8')

export class ReviewHandoff {
  readonly #directory: string
  readonly #schema: string

  constructor(readonly root: string, pluginRoot: string, readonly reviewerId: string, readonly reviewerKey: KeyObject, readonly now = Date.now) {
    if (!validReviewerId(reviewerId)) throw new Error('invalid reviewer identity')
    if (reviewerKey.type !== 'public' || reviewerKey.asymmetricKeyType !== 'ed25519') {
      throw new Error('an Ed25519 public key for the reviewer is required')
    }
    const admin = git(['rev-parse', '--absolute-git-dir'], root)
    const path = admin.stdout.trimEnd()
    if (!admin.ok || !isAbsolute(path)) throw new Error('cannot find the Git worktree metadata directory')
    this.#directory = join(path, DIR)
    this.#schema = reportSchemaFile(pluginRoot, 'review-runner')
  }

  #directoryReady(create: boolean): boolean {
    if (create) {
      try { mkdirSync(this.#directory, { mode: 0o700 }) } catch (error) { if (errorCode(error) !== 'EEXIST') throw error }
    }
    try {
      if (!lstatSync(this.#directory).isDirectory()) throw new Error('review queue must not be a symlink')
    } catch (error) {
      if (errorCode(error) === 'ENOENT' && !create) return false
      throw error
    }
    return true
  }

  #path(id: string, record: 'request' | 'claim' | 'response'): string {
    if (!ID.test(id)) throw new Error('invalid review request id')
    return join(this.#directory, `${id}.${record}.json`)
  }

  #rev(ref: string): string {
    const result = git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], this.root)
    const value = result.stdout.trim()
    if (!result.ok || !SHA.test(value)) throw new Error(`cannot resolve review commit ${ref}`)
    return value
  }

  #clean(): boolean {
    const status = git(['status', '--porcelain=v1', '--untracked-files=all'], this.root)
    if (!status.ok) throw new Error('cannot verify review candidate worktree')
    return status.stdout.trim() === ''
  }

  #readRequest(id: string): ReviewRequest {
    if (!this.#directoryReady(false)) throw new Error('unknown review request')
    const req = read<ReviewRequest>(this.#path(id, 'request'))
    if (req === undefined) throw new Error('unknown review request')
    if (req.id !== id || !RUN.test(req.run) || !validReviewerId(req.reviewerId) || req.stage !== STAGE || !SHA.test(req.base)
      || !SHA.test(req.head) || requestId(req.run, req.reviewerId, req.base, req.head) !== id || !Number.isSafeInteger(req.createdAt)) {
      throw new Error('invalid review request record')
    }
    return req
  }

  #mergeBase(baseRef: string, head: string): string {
    const fork = git(['merge-base', this.#rev(baseRef), head], this.root)
    const base = fork.stdout.trim()
    if (!fork.ok || !SHA.test(base)) throw new Error('cannot resolve review merge base')
    return base
  }

  #isCurrent(req: ReviewRequest, baseRef?: string): boolean {
    return this.#clean() && this.#rev('HEAD') === req.head
      && (baseRef === undefined || this.#mergeBase(baseRef, req.head) === req.base)
  }

  request(run: string, baseRef: string): ReviewRequest {
    if (!RUN.test(run)) throw new Error('invalid factory run id')
    if (!this.#clean()) throw new Error('commit the candidate before requesting review')
    const head = this.#rev('HEAD')
    const base = this.#mergeBase(baseRef, head)
    if (head === base) throw new Error('no committed candidate diff to review')
    const id = requestId(run, this.reviewerId, base, head)
    this.#directoryReady(true)
    putOnce(this.#path(id, 'request'), { id, run, reviewerId: this.reviewerId, stage: STAGE, base, head, createdAt: this.now() })
    return this.#readRequest(id)
  }

  #validateReport(report: unknown): void {
    const problems = new SchemaChecker().violations(this.#schema, report)
    if (problems.length) throw new Error(`invalid pre-review report: ${problems.join('; ')}`)
    const spec = report as { status: string; verdict?: string; actOn?: unknown[]; evidence: unknown[]; notChecked: unknown[] }
    if (spec.status === 'done' && ((spec.verdict !== 'clean' && spec.verdict !== 'act-on')
      || (spec.verdict === 'act-on' && !spec.actOn?.length) || !spec.evidence.length)) {
      throw new Error('completed review needs verdict, evidence, and Act on findings for act-on')
    }
    if (spec.status === 'done' && spec.verdict === 'clean' && spec.notChecked.length) {
      throw new Error('clean pre-review cannot omit checks within its assigned review scope')
    }
  }

  #checkSignature(id: string, claim: Claim | undefined, response: ReviewResponse): void {
    if (claim === undefined || !ID.test(claim.token) || typeof response.signature !== 'string'
      || !/^[A-Za-z0-9_-]{86}$/.test(response.signature)
      || !verify(null, reviewPayload(id, this.reviewerId, claim.token, response.report), this.reviewerKey, Buffer.from(response.signature, 'base64url'))) {
      throw new Error('invalid review signature')
    }
  }

  status(id: string, expectedRun?: string, baseRef?: string): ReviewState {
    const req = this.#readRequest(id)
    if (req.reviewerId !== this.reviewerId) throw new Error('review request belongs to a different reviewer')
    if (expectedRun !== undefined && req.run !== expectedRun) throw new Error('review request belongs to a different coordinator')
    if (!this.#isCurrent(req, baseRef)) return { ...req, state: 'stale' }
    const claim = read<Claim>(this.#path(id, 'claim'))
    const result = read<ReviewResponse>(this.#path(id, 'response'))
    if (result !== undefined) {
      this.#checkSignature(id, claim, result)
      this.#validateReport(result.report)
      if (!this.#isCurrent(req, baseRef)) return { ...req, state: 'stale' }
      return { ...req, state: 'completed', report: result.report }
    }
    if (claim === undefined) return { ...req, state: 'pending' }
    if (!Number.isSafeInteger(claim.expiresAt) || claim.expiresAt <= this.now()) return { ...req, state: 'blocked' }
    return { ...req, state: 'running', expiresAt: claim.expiresAt }
  }

  wait(id: string, timeoutMs: number, expectedRun?: string, baseRef?: string, signal?: AbortSignal): Promise<ReviewState> {
    return waitForChange(
      () => this.status(id, expectedRun, baseRef),
      (value) => value.state !== 'pending' && value.state !== 'running',
      watchDirectory(this.#directory),
      new Set([`${id}.request.json`, `${id}.claim.json`, `${id}.response.json`]),
      timeoutMs,
      signal,
    )
  }

  list(expectedRun?: string): ReviewState[] {
    if (!this.#directoryReady(false)) return []
    return readdirSync(this.#directory)
      .filter((name) => /^[a-f0-9]{64}\.request\.json$/.test(name))
      .map((name) => name.slice(0, 64))
      .filter((id) => {
        const req = this.#readRequest(id)
        return req.reviewerId === this.reviewerId && (expectedRun === undefined || req.run === expectedRun)
      })
      .map((id) => this.status(id, expectedRun))
  }

  claim(id: string, expectedRun?: string): Claim {
    const state = this.status(id, expectedRun)
    if (state.state !== 'pending') throw new Error(`review request already claimed or unavailable: ${state.state}`)
    const claim = { token: randomBytes(32).toString('hex'), expiresAt: this.now() + CLAIM_MS }
    if (!putOnce(this.#path(id, 'claim'), claim)) throw new Error('review request already claimed')
    return claim
  }

  complete(id: string, token: string, report: unknown, signature: string, expectedRun?: string): unknown {
    const state = this.status(id, expectedRun)
    if (state.state !== 'running') throw new Error(`cannot complete a ${state.state} review`)
    const claim = read<Claim>(this.#path(id, 'claim'))
    if (claim?.token !== token || !ID.test(token)) throw new Error('invalid review claim')
    const response = { report, signature }
    this.#checkSignature(id, claim, response)
    this.#validateReport(report)
    if (!putOnce(this.#path(id, 'response'), response)) throw new Error('review result already exists')
    return report
  }
}
