import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { git } from '../src/core/git'
import { appendJournal, readJournal } from '../src/core/journal'
import { reportProblems } from '../src/hook/agent-report'
import { preMr, skipVerify, workingTree, type PreMrContext } from '../src/pre-mr/pre-mr'
import { appendRow, journalLocation } from '../src/task-status/task-status'

let dirs: string[] = []
let root: string
let out: string[]
let err: string[]

const write = (base: string, file: string, text: string): void => {
  mkdirSync(dirname(join(base, file)), { recursive: true })
  writeFileSync(join(base, file), text)
}

const gitIn = (cwd: string, ...args: string[]): void => {
  const result = git(['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], cwd)
  expect(result.ok, result.stderr).toBe(true)
}

const context = (cwd: string = root): PreMrContext => ({ cwd, io: { out: (text) => out.push(text), err: (text) => err.push(text) } })

const run = (args: string[], cwd?: string): number => preMr(args, context(cwd))
const skip = (args: string[]): number => skipVerify(args, context())
const stdout = (): string => out.join('')
const stderr = (): string => err.join('')

beforeEach(() => {
  vi.stubEnv('BERTH_AGENT_ID', '')
  root = mkdtempSync(join(tmpdir(), 'jig-pre-mr-'))
  dirs.push(root)
  out = []
  err = []
  gitIn(root, 'init', '-q', '-b', 'main')
  write(root, 'src/a.ts', 'export const a = 1\n')
  write(root, 'src/App.vue', '<template><div /></template>\n')
  write(root, '.jig/config.jsonc', '{}\n')
  gitIn(root, 'add', '-A')
  gitIn(root, 'commit', '-qm', 'base')
  gitIn(root, 'checkout', '-qb', 'feature')
})

afterEach(() => {
  vi.unstubAllEnvs()
  dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  dirs = []
})

describe('jig pre-mr', () => {
  it('rejects ambiguous legacy receipts before they can hide failed or unverified checks', () => {
    const glued = Array.from({ length: 15 }, (_, i) => `HP-${i}: run -> ${i === 12 ? 'failed' : 'passed'}`).join(' ')
    for (const proof of [glued, 'HP: run -> passed EXC: probe -> not checked', 'HP: run -> unknown', 'HP: run -> passed; ALT: missing', 'bare text']) {
      expect(run(['verdict', 'PASS', proof]), proof).toBe(1)
    }
    expect(readJournal(root).map((entry) => entry.rule)).toEqual(Array(5).fill('invalid'))
    write(root, 'src/a.ts', 'export const a = 2\n')
    expect(run(['verdict', 'PASS', 'HP: run -> passed'])).toBe(0)
    const receipt = readJournal(root).at(-1)
    if (!receipt) throw new Error('missing receipt')
    const { items, ts, ...legacy } = receipt
    appendJournal(root, { ...legacy, message: glued, ts: new Date(Date.parse(ts) + 1).toISOString() })
    out = []
    expect(run(['main', '--json'])).toBe(1)
    expect(JSON.parse(stdout())).toMatchObject({ ready: false, verdict: { status: 'FAIL' }, evidence: [] })
  })

  it('checks every row of the verifier report and preserves each result across the journal and factory boundary', () => {
    vi.stubEnv('CLAUDE_PLUGIN_ROOT', resolve(__dirname, '..'))
    write(root, 'src/a.ts', 'export const a = 2\n')
    const items = Array.from({ length: 15 }, (_, i) => ({
      item: `HP-${i}`, check: 'a -> b; c: d', result: 'passed', detail: 'x'.repeat(320),
    }))
    const report = { status: 'done', verdict: 'PASS', summary: 'run', evidence: [], notChecked: [], decisions: [], questions: [], items }
    const privateDir = mkdtempSync(join(tmpdir(), 'jig-report-'))
    dirs.push(privateDir)
    const submit = (body: unknown) => {
      write(privateDir, 'report.json', typeof body === 'string' ? body : JSON.stringify(body))
      return run(['verdict', '--factory', '--report', join(privateDir, 'report.json')])
    }
    const last = items[14]
    for (const invalid of [null, { ...last, result: 'failed' }, { ...last, check: '  ' }, { ...last, result: 'unknown' },
      { ...last, items: [{ result: 'failed' }] }, { ...last, nested: { result: 'failed' } }, items[0]]) {
      expect(submit({ ...report, items: [...items.slice(0, 14), invalid] })).toBe(1)
    }
    expect(submit({ ...report, items: [] })).toBe(1)
    expect(readJournal(root).some((entry) => entry.items !== undefined || entry.message !== undefined)).toBe(false)
    expect(submit(report)).toBe(0)
    out = []
    expect(run(['main', '--json'])).toBe(0)
    const { evidence, verdict } = JSON.parse(stdout())
    expect(evidence.map((entry: { item: string }) => entry.item)).toEqual(items.map((row) => row.item))
    expect(verdict.items).toMatchObject(items)

    expect(submit('{"summary":"private case",')).toBe(1)
    out = []
    expect(run(['main', '--json'])).toBe(1)
    expect(JSON.parse(stdout())).toMatchObject({ ready: false, verdict: { status: 'FAIL' }, evidence: [] })

    expect(submit({ ...report, status: 'issues', verdict: 'FAIL', items: [
      ...items, { item: 'ALT', check: 'device', result: 'not checked', detail: 'offline' },
      { item: 'private case', set: 'hidden', check: 'secret command', result: 'failed', detail: 'secret output' },
    ] })).toBe(0)
    expect(JSON.stringify(readJournal(root))).not.toMatch(/secret|private case/)
    out = []
    expect(run(['main', '--json'])).toBe(1)
    expect(JSON.parse(stdout())).toMatchObject({
      ready: false,
      verdict: { status: 'FAIL', items: expect.arrayContaining([expect.objectContaining({ result: 'failed' })]) },
      notChecked: expect.arrayContaining(['ALT: offline']),
    })
    expect(stdout()).not.toMatch(/secret|private case/)
    expect(stdout()).toContain('Hidden checks')
  })

  it('asks for no UI receipt without a ui section, but for a verdict on the current files', () => {
    write(root, 'src/App.vue', '<template><span /></template>\n')

    expect(run(['main'])).toBe(1)
    expect(stderr()).toContain('UI: no ui section in .jig/config.jsonc, not checked')
    expect(stderr()).toContain('- verdict: not recorded. Run: spawn agent `jig:verifier`')
    expect(stderr()).not.toContain('Verification level: full')

    expect(run(['verdict', 'FAIL', 'AC1: unit test -> failed: span missing'])).toBe(0)
    err = []
    expect(run(['main'])).toBe(1)
    expect(stderr()).toContain('- verdict: FAIL at ')

    expect(run(['verdict', 'PASS', 'AC1: unit test -> passed: span renders'])).toBe(0)
    out = []
    expect(run(['main'])).toBe(0)
    expect(stdout()).toContain('Verdict: PASS (AC1: unit test -> passed: span renders)')

    write(root, 'src/App.vue', '<template><b /></template>\n')
    err = []
    expect(run(['main'])).toBe(1)
    expect(stderr()).toMatch(/- verdict: the last one at \S+ predates edits/)
  })

  it('reads paths after -- from the current directory and refuses a scope with no changes', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')
    expect(run(['verdict', 'PASS', 'AC1: read a -> passed: 2'])).toBe(0)

    expect(run(['main', '--', 'a.ts'], join(root, 'src'))).toBe(0)
    expect(() => run(['main', '--', 'src/a.ts'], join(root, 'src'))).toThrow('nothing changed against main under src/src/a.ts')
    expect(() => run(['main', '--', '../../elsewhere.ts'], join(root, 'src'))).toThrow('../../elsewhere.ts is outside the repository')
  })

  it('prints the same state as JSON for a runner', () => {
    write(root, 'src/App.vue', '<template><span /></template>\n')
    expect(run(['main', '--json'])).toBe(1)
    expect(JSON.parse(stdout())).toMatchObject({ ready: false, verdict: { status: 'missing' }, ui: { state: 'no-ui-section' }, notChecked: ['UI: no ui section in .jig/config.jsonc'] })

    expect(skip(['--level', 'unit-test', '--why', 'no display'])).toBe(0)
    expect(run(['verdict', 'PASS', 'AC1: render -> passed'])).toBe(0)
    out = []
    expect(run(['main', '--json'])).toBe(0)
    expect(JSON.parse(stdout())).toMatchObject({
      ready: true,
      base: { ref: 'main' },
      verdict: { status: 'PASS+NOTES', evidence: 'AC1: render -> passed' },
      notChecked: ['UI: no ui section in .jig/config.jsonc', 'checks waived at level unit-test (no display)'],
    })
  })

  it('snapshots a same-size edit at the index timestamp without refreshing the real index', () => {
    gitIn(root, 'config', 'core.trustctime', 'false')
    gitIn(root, 'config', 'core.checkStat', 'minimal')
    const file = join(root, 'src/a.ts')
    const index = join(root, '.git/index')
    const timestamp = Math.floor(Date.now() / 1000) - 60
    write(root, 'src/a.ts', 'export const a = 10\n')
    utimesSync(file, timestamp, timestamp)
    gitIn(root, 'add', 'src/a.ts')
    utimesSync(index, timestamp, timestamp)
    write(root, 'src/a.ts', 'export const a = 20\n')
    utimesSync(file, timestamp, timestamp)
    const snapshot = workingTree(root)
    expect(git(['show', snapshot + ':src/a.ts'], root).stdout).toBe('export const a = 20\n')
    expect(git(['show', ':src/a.ts'], root).stdout).toBe('export const a = 10\n')
  })

  it('gives a description the verifier proofs of the current files and the items it could not prove, and drops proofs of older files', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')
    const padding = 'x'.repeat(400)
    expect(run(['verdict', 'PASS+NOTES', `HP-1: node --test test/a.test.js -> passed, 3 tests; ${padding}; HID-2: notes rm twice -> passed, second exits 1; EXC-1: unit test of the error path -> not checked: needs a full disk; a proxy gave exit 1`])).toBe(0)
    out = []
    run(['main', '--json'])
    const report = JSON.parse(stdout())
    expect(report.evidence).toEqual([
      { source: 'verifier', item: 'HP-1', set: 'visible', check: 'node --test test/a.test.js', result: `passed, 3 tests; ${padding}`, at: expect.any(String) },
      { source: 'verifier', item: 'HID-2', set: 'hidden', check: 'notes rm twice', result: 'passed, second exits 1', at: expect.any(String) },
    ])
    expect(report.notChecked[0]).toBe('EXC-1: needs a full disk; a proxy gave exit 1')

    write(root, 'src/a.ts', 'export const a = 3\n')
    out = []
    run(['main', '--json'])
    expect(JSON.parse(stdout())).toMatchObject({ verdict: { status: 'missing' }, evidence: [] })
  })

  it('keeps a change on a sensitive path at medium risk whatever the rating, and leaves a plain one low', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')
    expect(run(['risk', 'low', 'alignment low, impact low, verification low, rollback low, detection low'])).toBe(0)
    out = []
    run(['main', '--json'])
    expect(JSON.parse(stdout()).risk).toMatchObject({ level: 'low', rated: 'low', floor: { level: 'low', reasons: [] } })

    write(root, '.jig/config.jsonc', '{ "risk": { "sensitivePaths": ["src/auth/**"] } }\n')
    write(root, 'src/auth/token.ts', 'export const ttl = 60\n')
    expect(run(['risk', 'low', 'a one-line constant'])).toBe(0)
    out = []
    err = []
    run(['main', '--json'])
    expect(JSON.parse(stdout()).risk).toMatchObject({ level: 'medium', rated: 'low', floor: { level: 'medium', reasons: ['sensitive path src/auth/token.ts'] } })
    run(['main'])
    expect(stderr()).toContain('Risk: medium, raised from low (floor medium: sensitive path src/auth/token.ts): a one-line constant')
  })

  it('records a break-it result', () => {
    expect(run(['break-it', 'no bugs found; offline mode not tested'])).toBe(0)
    expect(readJournal(root).find((record) => record.kind === 'break-it')).toMatchObject({ message: 'no bugs found; offline mode not tested' })
  })

  it('refuses PASS with not-checked items, non-FAIL with failed items, and non-FAIL with missing UI receipts', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')

    expect(run(['verdict', 'PASS', 'AC1: test -> passed; AC2: live app -> not checked: server down'])).toBe(1)
    expect(stderr()).toContain('cannot record PASS: evidence has not-checked items (AC2)')

    err = []
    expect(run(['verdict', 'PASS+NOTES', 'AC1: test -> failed: exit 1'])).toBe(1)
    expect(stderr()).toContain('cannot record PASS+NOTES: evidence has failed items (AC1)')

    write(root, '.jig/config.jsonc', '{ "ui": { "targets": [{ "name": "web", "runtime": "browser", "proof": "auto", "widths": [1280] }], "themes": [{ "name": "light" }] } }\n')
    err = []
    expect(run(['verdict', 'PASS', 'AC1: test -> passed'])).toBe(1)
    expect(stderr()).toContain('cannot record PASS: missing UI receipts (ui-scope)')

    err = []
    expect(run(['verdict', 'FAIL', 'UI: jig pre-mr -> failed: missing ui-scope'])).toBe(0)
  })
})

describe('verifier report schema', () => {
  const schema = resolve(__dirname, '..', 'schema', 'reports', 'verifier.schema.json')
  const report = (overrides: Record<string, unknown>): string => {
    const body = {
      status: 'done',
      summary: 'checked',
      evidence: ['vitest -> ok'],
      notChecked: [],
      decisions: [],
      questions: [],
      verdict: 'PASS',
      items: [{ item: 'AC1', set: 'visible', check: 'vitest', result: 'passed', detail: '3 passed' }],
      ...overrides,
    }
    return `STATUS: ${body.status}\n\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\`\n`
  }

  it('rejects PASS with non-empty notChecked or non-passed items, and PASS+NOTES with failed items', () => {
    expect(reportProblems(report({}), schema)).toEqual([])
    expect(reportProblems(report({ notChecked: ['live UI skipped'] }), schema)).toContain('$.notChecked: expected at most 0 items')
    expect(
      reportProblems(report({ items: [{ item: 'AC1', set: 'visible', check: 'ui', result: 'not checked', detail: 'offline' }] }), schema),
    ).toContain('$.items[0].result: expected "passed"')
    expect(
      reportProblems(
        report({ status: 'issues', verdict: 'PASS+NOTES', notChecked: ['live UI'], items: [{ item: 'AC1', set: 'visible', check: 'ui', result: 'not checked', detail: 'offline' }] }),
        schema,
      ),
    ).toEqual([])
    expect(
      reportProblems(
        report({ status: 'issues', verdict: 'PASS+NOTES', items: [{ item: 'AC1', set: 'visible', check: 'ui', result: 'failed', detail: 'missing label' }] }),
        schema,
      ),
    ).toContain('$.items[0].result: expected one of "passed", "not checked"')
  })
})

describe('jig skip-verify', () => {
  it('records the level and mirrors it to the task journal', () => {
    const location = journalLocation(root)
    appendRow(location.journal, { phase: 'start', decision: 'task' }, new Date())

    expect(skip(['--level', 'unit-test', '--why', 'no runnable app here'])).toBe(0)
    expect(stdout()).toContain('Verification level: unit-test (no runnable app here)')
    expect(readJournal(root).find((record) => record.kind === 'skip-verify')).toMatchObject({ rule: 'unit-test', message: 'no runnable app here' })
    expect(readFileSync(location.journal, 'utf8')).toMatch(/\tverify\tskip-verify:unit-test\tno runnable app here\t/)
  })
})

describe('arguments', () => {
  it.each([
    ['skip-verify without --why', () => skip(['--level', 'none'])],
    ['skip-verify with an unknown level', () => skip(['--level', 'e2e', '--why', 'x'])],
    ['skip-verify with an empty reason', () => skip(['--level', 'none', '--why', ' '])],
    ['skip-verify with an unknown option', () => skip(['--level', 'none', '--why', 'x', '--force'])],
    ['pre-mr with two bases', () => run(['main', 'other'])],
    ['pre-mr with an unknown option', () => run(['--force'])],
    ['pre-mr with no path after --', () => run(['main', '--'])],
    ['break-it without a result', () => run(['break-it'])],
    ['verdict with an unknown status', () => run(['verdict', 'OK', 'x'])],
  ])('%s exits 2', (_name, call) => {
    expect(call()).toBe(2)
    expect(stderr()).toMatch(/^jig: /)
  })
})

describe('factory behavior proof', () => {
  it('requires fresh break-it on behavior changes without visual proof or a ui profile', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')
    expect(run(['verdict', 'PASS', 'HP-1: unit check -> passed'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(1)
    expect(JSON.parse(stdout()).breakIt).toMatchObject({ state: 'missing', rule: 'behavior-scope' })

    expect(run(['behavior', 'changed', 'saved state is restored on reopen'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(1)
    expect(JSON.parse(stdout()).breakIt).toMatchObject({ state: 'missing', rule: 'break-it' })
    expect(run(['break-it', '--passed', 'saved and reopened the same state in the app'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(0)
    expect(JSON.parse(stdout())).toMatchObject({
      ui: { state: 'no-ui-section' }, breakIt: { state: 'recorded' },
      evidence: expect.arrayContaining([expect.objectContaining({ source: 'break-it' })]),
    })

    expect(run(['break-it', '--blocked', 'stand not available'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(1)
    expect(JSON.parse(stdout()).breakIt).toMatchObject({ state: 'missing', rule: 'break-it' })
    expect(run(['break-it', 'stand unavailable; no checks ran'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(1)

    write(root, 'src/a.ts', 'export const a = 3\n')
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(1)
    expect(JSON.parse(stdout())).toMatchObject({ breakIt: { state: 'missing', rule: 'behavior-scope' }, evidence: [] })
  })

  it('allows an explicit non-behavior change without visiting the running app', () => {
    write(root, 'src/a.ts', 'export const a = 2\n')
    expect(run(['behavior', 'none', 'offline metric calculation'])).toBe(0)
    expect(run(['verdict', 'PASS', 'AC1: unit checks -> passed'])).toBe(0)
    out = []
    expect(run(['main', '--factory', '--json'])).toBe(0)
    expect(JSON.parse(stdout()).breakIt).toEqual({ state: 'not-needed' })
  })
})

it('keeps hidden check details out of the factory journal and PR evidence', () => {
  write(root, 'src/a.ts', 'export const a = 2\n')
  const proof = 'HP-1: unit check -> passed; HID-9: private command -> passed: secret oracle'
  expect(run(['behavior', 'none', 'internal CLI'])).toBe(0)
  expect(run(['verdict', '--factory', 'PASS', proof])).toBe(0)
  const serialized = JSON.stringify(readJournal(root))
  expect(serialized).not.toContain('private command')
  expect(serialized).not.toContain('HID-9')

  // Old receipts on a branch must not leak via the factory PR path either.
  expect(run(['verdict', 'PASS', proof])).toBe(0)
  out = []
  expect(run(['main', '--factory', '--json'])).toBe(0)
  expect(stdout()).not.toContain('private command')
  expect(stdout()).not.toContain('HID-9')
  expect(stdout()).toContain('Hidden checks')
})
