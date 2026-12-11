import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  caseRefProblems,
  formatMatrixTable,
  harnessCommand,
  leaks,
  parseRepoRef,
  roleHash,
  scaffold,
  targetStatus,
  type RoleTarget,
} from '../evals/roles.mjs'

const dirs: string[] = []
const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-role-evals-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const target: RoleTarget = { name: 'triage-exit', role: 'triage', scorer: 'exit', bar: 0.9 }
const cases = Array.from({ length: 10 }, (_, index) => ({ id: `case-${index}` }))

describe('role evals gate', () => {
  it('fails and names the target when the role changed since the baseline or it scores below the bar', () => {
    const root = temp()
    mkdirSync(join(root, 'agents'))
    writeFileSync(join(root, 'agents', 'triage.md'), 'role v1')
    const passing = { roleHash: roleHash(root, 'triage'), cases: cases.map(({ id }) => ({ id, pass: id !== 'case-0' })) }
    expect(targetStatus(root, target, cases, passing)).toEqual({ ok: true, line: 'triage-exit: 90% of 10 cases, bar 90%' })
    writeFileSync(join(root, 'agents', 'triage.md'), 'role v2')
    expect(targetStatus(root, target, cases, passing).line).toMatch(/^triage-exit: agents\/triage\.md or its schema changed since the baseline/)
    const worse = { roleHash: roleHash(root, 'triage'), cases: cases.map(({ id }) => ({ id, pass: !['case-0', 'case-1'].includes(id) })) }
    expect(targetStatus(root, target, cases, worse)).toEqual({ ok: false, line: 'triage-exit: 80% of 10 cases, bar 90%: below the bar, triage got worse' })
  })

  it('rejects a case that leaks a tracker key or a private name', () => {
    const dir = temp()
    writeFileSync(join(dir, 'brief.md'), 'Fix the export, as PROJ-123 says.\nHP-1 stays an acceptance id.\n')
    writeFileSync(join(dir, 'case.json'), '{ "source": "Acme Corp backlog" }\n')
    expect(leaks(dir, [{ label: 'private name', regex: /acme corp/i }]).map((leak) => leak.replace(/^.*\//, ''))).toEqual(['case.json:1: private name'])
    expect(leaks(dir).filter((leak) => leak.endsWith('tracker key')).map((leak) => leak.replace(/^.*\//, ''))).toEqual(['brief.md:1: tracker key'])
  })

  it('parses and validates startingRepoRefs shorthands and objects', () => {
    const sha = 'a'.repeat(40)
    expect(parseRepoRef(`github.com:org/repo@${sha}`)).toEqual({ repo: 'github.com:org/repo', ref: sha })
    expect(parseRepoRef(`https://github.com/org/repo.git@${sha}`)).toEqual({ repo: 'https://github.com/org/repo.git', ref: sha })
    expect(parseRepoRef(`git@github.com:org/repo.git@${sha}`)).toEqual({ repo: 'git@github.com:org/repo.git', ref: sha })
    expect(parseRepoRef({ repo: '/local/repo', ref: sha, path: 'packages/api' })).toEqual({ repo: '/local/repo', ref: sha, path: 'packages/api' })

    expect(() => parseRepoRef('github.com:org/repo@shortsha')).toThrow(/40-character hex/)
    expect(() => parseRepoRef('github.com:org/repo')).toThrow(/expected/)
    expect(() => parseRepoRef({ repo: 'org/repo', ref: 'z'.repeat(40) })).toThrow(/40-character hex/)
    expect(() => parseRepoRef({ repo: 'org/repo', ref: sha, path: '../escape' })).toThrow(/relative without "\.\."/)

    expect(caseRefProblems([{ id: 'bad', startingRepoRefs: ['org/repo@1234'] }])).toEqual([
      expect.stringMatching(/^bad: startingRepoRefs\[0\]: .*40-character hex/),
    ])
    expect(caseRefProblems([{ id: 'dup', startingRepoRefs: [`org/a@${sha}`, `other/a@${sha}`] }])).toEqual([
      'dup: startingRepoRefs[1]: duplicate checkout path "a"',
    ])
  })

  it('scaffolds a pinned older commit SHA from a local git repository without network', () => {
    const source = temp()
    const runGit = (cwd: string, args: string[]): string => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
      expect(result.status).toBe(0)
      return result.stdout.trim()
    }
    runGit(source, ['init', '-q', '-b', 'main'])
    writeFileSync(join(source, 'file.txt'), 'v1\n')
    runGit(source, ['add', '-A'])
    runGit(source, ['-c', 'user.email=test@jig', '-c', 'user.name=test', 'commit', '-qm', 'first'])
    const olderSha = runGit(source, ['rev-parse', 'HEAD'])

    writeFileSync(join(source, 'file.txt'), 'v2\n')
    writeFileSync(join(source, 'later.txt'), 'only in v2\n')
    runGit(source, ['add', '-A'])
    runGit(source, ['-c', 'user.email=test@jig', '-c', 'user.name=test', 'commit', '-qm', 'second'])

    const singleDir = scaffold({ id: 'replay-single', startingRepoRefs: [`${source}@${olderSha}`] })
    dirs.push(singleDir)
    expect(runGit(singleDir, ['rev-parse', 'HEAD'])).toBe(olderSha)
    expect(readFileSync(join(singleDir, 'file.txt'), 'utf8').trim()).toBe('v1')
    expect(existsSync(join(singleDir, 'later.txt'))).toBe(false)

    const nestedDir = scaffold({ id: 'replay-path', startingRepoRefs: [{ repo: source, ref: olderSha, path: 'sub/app' }] })
    dirs.push(nestedDir)
    expect(runGit(join(nestedDir, 'sub', 'app'), ['rev-parse', 'HEAD'])).toBe(olderSha)
    expect(readFileSync(join(nestedDir, 'sub', 'app', 'file.txt'), 'utf8').trim()).toBe('v1')
  })

  it('builds invocation commands for claude, codex, grok and opencode harnesses', () => {
    const claude = harnessCommand({ harness: 'claude', model: 'sonnet', effort: 'high', role: 'triage', pluginRoot: '/plug', brief: 'check ticket' })
    expect(claude.command).toBe('claude')
    expect(claude.args).toEqual(expect.arrayContaining(['--agent', 'jig:triage', '--plugin-dir', '/plug', '--model', 'sonnet', '--effort', 'high']))
    expect(claude.input).toBe('check ticket')
    expect(claude.env).toEqual({ JIG_ROLE: 'jig:triage' })
    expect(claude.streamJson).toBe(true)

    const codex = harnessCommand({ harness: 'codex', model: 'gpt-5', effort: 'medium', role: 'planner', pluginRoot: '/plug', brief: 'plan it' })
    expect(codex.command).toBe('codex')
    expect(codex.args).toEqual(['exec', '--skip-git-repo-check', '--model', 'gpt-5', '-c', 'model_reasoning_effort=medium', '-'])
    expect(codex.input).toContain('/plug/agents/planner.md')
    expect(codex.input).toContain('plan it')
    expect(codex.env).toEqual({ JIG_ROLE: 'planner' })

    const grok = harnessCommand({ harness: 'grok', model: 'grok-code', effort: 'low', role: 'verifier', pluginRoot: '/plug', brief: 'verify', cwd: '/run' })
    expect(grok.command).toBe('grok')
    expect(grok.args).toEqual(['-p', '--trust', '--no-auto-update', '--model', 'grok-code', '--effort', 'low', '--cwd', '/run'])

    const opencode = harnessCommand({ harness: 'opencode', model: 'anthropic/sonnet', effort: 'high', role: 'triage', pluginRoot: '/plug', brief: 'go' })
    expect(opencode.command).toBe('opencode')
    expect(opencode.args).toEqual(['run', '--model', 'anthropic/sonnet', '--variant', 'high'])

    expect(() => harnessCommand({ harness: 'unknown', role: 'triage' })).toThrow(/unknown harness/)
  })

  it('formats a side-by-side matrix table with pass rate and duration', () => {
    const table = formatMatrixTable({
      target: 'triage-exit',
      role: 'triage',
      configurations: [
        {
          name: 'sonnet-med',
          harness: 'claude',
          model: 'sonnet',
          effort: 'medium',
          passed: 2,
          total: 2,
          passRate: 1,
          totalDurationMs: 12000,
          avgDurationMs: 6000,
          cases: [
            { id: 'c1', pass: true, durationMs: 5000 },
            { id: 'c2', pass: true, durationMs: 7000 },
          ],
        },
        {
          name: 'codex-high',
          harness: 'codex',
          model: 'gpt-5',
          effort: 'high',
          passed: 1,
          total: 2,
          passRate: 0.5,
          totalDurationMs: 20000,
          avgDurationMs: 10000,
          cases: [
            { id: 'c1', pass: true, durationMs: 9000 },
            { id: 'c2', pass: false, durationMs: 11000 },
          ],
        },
      ],
    })
    expect(table).toContain('| sonnet-med | claude | sonnet | medium | 2/2 | 100% | 6.0s | 12.0s |')
    expect(table).toContain('| codex-high | codex | gpt-5 | high | 1/2 | 50% | 10.0s | 20.0s |')
    expect(table).toContain('| c2 | pass (7.0s) | fail (11.0s) |')
  })
})
