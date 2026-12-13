import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runFactoryReplay } from '../evals/factory-replay.mjs'

const dirs: string[] = []
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const makeCase = (program = "const value = readFileSync('value', 'utf8'); result(value === 'good' ? 'pass' : 'fail')") => {
  const root = mkdtempSync(join(tmpdir(), 'jig-test-factory-'))
  dirs.push(root)
  const repo = join(root, 'repo')
  git(root, 'init', '-q', repo)
  git(repo, 'config', 'user.name', 'eval')
  git(repo, 'config', 'user.email', 'eval@example.invalid')
  const commit = (value: string) => {
    writeFileSync(join(repo, 'value'), value)
    git(repo, 'add', 'value')
    git(repo, 'commit', '-qm', value)
    return git(repo, 'rev-parse', 'HEAD')
  }
  const baseSha = commit('start')
  const negative = { path: 'bad', sha: commit('bad') }
  const positive = { path: 'good', sha: commit('good') }
  const candidate = { path: 'candidate', sha: commit('result') }
  for (const item of [negative, positive, candidate]) {
    git(repo, 'worktree', 'add', '-q', '--detach', join(root, item.path), item.sha)
  }
  const code = [
    "import { readFileSync, writeFileSync } from 'node:fs'",
    "const result = (verdict) => { console.log('JIG_FACTORY_RESULT ' + verdict); process.exitCode = { pass: 0, fail: 1, blocked: 2 }[verdict] }",
    program,
  ].join('\n')
  writeFileSync(join(root, 'check.mjs'), code)
  const adapter = { file: 'check.mjs', sha256: createHash('sha256').update(code).digest('hex') }
  const document = { version: 1, caseId: 'replay', baseSha, negative, positive, candidate, adapter }
  const file = join(root, 'case.json')
  const save = () => writeFileSync(file, JSON.stringify(document))
  save()
  return { root, file, document, save }
}

describe('factory replay', () => {
  it('runs one fixed oracle on both controls, then scores the candidate independently', () => {
    const { file, document } = makeCase()
    expect(runFactoryReplay(file)).toMatchObject({
      calibrated: true, negative: { sha: document.negative.sha, verdict: 'fail' },
      positive: { sha: document.positive.sha, verdict: 'pass' },
      candidate: { sha: document.candidate.sha, verdict: 'fail' },
    })
  })

  it('does not count a setup failure as detecting the defect or grade any candidate', () => {
    const { file } = makeCase("if (readFileSync('value', 'utf8') === 'bad') process.exit(1); result('pass')")
    const report = runFactoryReplay(file)
    expect(report).toMatchObject({ calibrated: false, negative: { verdict: 'blocked' }, positive: { verdict: 'pass' } })
    expect(report.candidate).toBeUndefined()
  })

  it('rejects dirty snapshots and a changed oracle without producing a passing grade', () => {
    const { file, root } = makeCase()
    writeFileSync(join(root, 'bad', 'value'), 'unsaved')
    expect(runFactoryReplay(file).negative).toMatchObject({ verdict: 'blocked', reason: 'checkout is not clean' })
    writeFileSync(join(root, 'check.mjs'), 'process.exit(1)')
    expect(runFactoryReplay(file).positive).toMatchObject({ verdict: 'blocked', reason: 'checker hash does not match' })
  })

  it('blocks if a check changes the candidate instead of testing it', () => {
    const { file } = makeCase(
      "const value = readFileSync('value', 'utf8'); if (value === 'result') writeFileSync('value', 'good'); result(value === 'bad' ? 'fail' : 'pass')",
    )
    expect(runFactoryReplay(file)).toMatchObject({
      calibrated: true, candidate: { verdict: 'blocked', reason: 'checkout is not clean' },
    })
  })

  it('makes an oracle failure visible to shell workflows as an exit code', () => {
    const { file } = makeCase()
    const result = spawnSync(process.execPath, ['evals/factory-replay.mjs', file], { encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ calibrated: true, candidate: { verdict: 'fail' } })
  })
})

it('refuses to grade the positive control as an apparent candidate', () => {
  const { file, document, save } = makeCase()
  document.candidate = { ...document.positive }
  save()
  expect(() => runFactoryReplay(file)).toThrow('candidate must be a separate checkout')
})
