import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'

const sha1 = /^[a-f0-9]{40}$/
const sha256 = /^[a-f0-9]{64}$/
const marker = /^JIG_FACTORY_RESULT (pass|fail|blocked)$/
const exitOf = { pass: 0, fail: 1, blocked: 2 }

const env = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
const git = (cwd, ...args) =>
  spawnSync('git', args, { cwd, env: env(), encoding: 'utf8', windowsHide: true, timeout: 15_000 })
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')

const checkoutProblem = ({ cwd, sha }, base) => {
  const root = git(cwd, 'rev-parse', '--show-toplevel')
  if (root.status !== 0 || realpathSync(root.stdout.trim()) !== cwd) return 'not a checkout root'
  const head = git(cwd, 'rev-parse', 'HEAD')
  if (head.status !== 0 || head.stdout.trim() !== sha) return 'wrong checkout SHA'
  if (git(cwd, 'merge-base', '--is-ancestor', base, sha).status !== 0) return 'base SHA is not an ancestor'
  const status = git(cwd, 'status', '--porcelain', '--untracked-files=normal')
  if (status.status !== 0 || status.stdout !== '') return 'checkout is not clean'
}

const blocked = (sha, reason, durationMs = 0) => ({ sha, verdict: 'blocked', reason, durationMs })
const duration = (start) => Math.round(performance.now() - start)

const runCheck = ({ checkout, adapter, base }) => {
  const start = performance.now()
  const sha = checkout.sha
  try {
    const before = checkoutProblem(checkout, base)
    if (before !== undefined) return blocked(sha, before)
    if (hash(adapter.file) !== adapter.sha256) return blocked(sha, 'checker hash does not match')
    const result = spawnSync(process.execPath, [adapter.file], {
      cwd: checkout.cwd, encoding: 'utf8', windowsHide: true, timeout: adapter.timeoutMs, maxBuffer: 8 * 1024 * 1024,
      env: { ...env(), JIG_FACTORY_CHECKOUT_SHA: sha },
    })
    const after = checkoutProblem(checkout, base)
    if (after !== undefined) return blocked(sha, after, duration(start))
    if (hash(adapter.file) !== adapter.sha256) return blocked(sha, 'checker changed during the run', duration(start))
    if (result.error || result.signal) return blocked(sha, 'checker did not finish normally', duration(start))
    const marks = result.stdout.split(/\r?\n/).flatMap((line) => marker.exec(line)?.slice(1) ?? [])
    const verdict = marks.length === 1 ? marks[0] : undefined
    if (verdict === undefined || result.status !== exitOf[verdict]) return blocked(sha, 'checker did not give one matching verdict', duration(start))
    if (verdict === 'blocked') return blocked(sha, 'checker could not reach the assertion', duration(start))
    return { sha, verdict, durationMs: duration(start) }
  } catch {
    return blocked(sha, 'checkout or checker is unavailable', duration(start))
  }
}

const object = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

const readManifest = (file) => {
  const doc = JSON.parse(readFileSync(file, 'utf8'))
  if (!object(doc) || doc.version !== 1 || typeof doc.caseId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(doc.caseId) ||
      typeof doc.baseSha !== 'string' || !sha1.test(doc.baseSha) || !object(doc.adapter)) {
    throw new Error('expected a version 1 factory replay manifest with caseId, baseSha and adapter')
  }
  const { file: adapterFile, sha256: digest, timeoutMs = 120_000 } = doc.adapter
  if (typeof adapterFile !== 'string' || !adapterFile || typeof digest !== 'string' || !sha256.test(digest) ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30 * 60_000) {
    throw new Error('adapter needs a file, SHA-256 and a timeout from 1 to 1800000 ms')
  }
  const dir = dirname(resolve(file))
  const checkout = (name) => {
    const value = doc[name]
    if (!object(value) || typeof value.path !== 'string' || !value.path ||
        typeof value.sha !== 'string' || !sha1.test(value.sha)) {
      throw new Error(name + ' needs a checkout path and full SHA')
    }
    return { cwd: realpathSync(resolve(dir, value.path)), sha: value.sha }
  }
  const adapter = { file: realpathSync(resolve(dir, adapterFile)), sha256: digest, timeoutMs }
  const negative = checkout('negative')
  const positive = checkout('positive')
  if (negative.sha === positive.sha || negative.cwd === positive.cwd) {
    throw new Error('negative and positive controls must be different commits in separate checkouts')
  }
  const candidate = doc.candidate === undefined ? undefined : checkout('candidate')
  if (candidate !== undefined && [negative.cwd, positive.cwd].includes(candidate.cwd)) {
    throw new Error('candidate must be a separate checkout from both controls')
  }
  return { caseId: doc.caseId, baseSha: doc.baseSha, adapter, negative, positive, candidate }
}

export const runFactoryReplay = (file) => {
  const manifest = readManifest(file)
  const { caseId, baseSha, adapter } = manifest
  const run = (checkout) => runCheck({ checkout, adapter, base: baseSha })
  const negative = run(manifest.negative)
  const positive = run(manifest.positive)
  const calibrated = negative.verdict === 'fail' && positive.verdict === 'pass'
  const candidate = calibrated && manifest.candidate !== undefined ? run(manifest.candidate) : undefined
  return { version: 1, caseId, baseSha, checkerSha256: adapter.sha256, calibrated, negative, positive, candidate }
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) throw new Error('usage: node evals/factory-replay.mjs <local-case.json>')
    const result = runFactoryReplay(process.argv[2])
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
    process.exitCode = !result.calibrated ? 2 : result.candidate === undefined ? 0 : exitOf[result.candidate.verdict]
  } catch (error) {
    process.stderr.write('factory-replay: ' + (error instanceof Error ? error.message : String(error)) + '\n')
    process.exitCode = 2
  }
}
