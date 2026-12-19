import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleHook } from '../src/hook/dispatch'
import { activeRunContext, logToActiveJournal, parseJournal, runTaskStatus } from '../src/task-status/task-status'

const T0 = new Date('2026-10-16T10:00:00.000Z')
const minutes = (n: number): string => new Date(T0.getTime() + n * 60_000).toISOString()
const HEADER = 'ts\tphase\tdecision\twhy\tevidence\tresult'

let root: string
let stdout: string[]
let stderr: string[]

const taskStatus = async (minute: number, ...args: string[]): Promise<number> => {
  vi.setSystemTime(minutes(minute))
  return runTaskStatus(args)
}

const slash = (path: string): string => path.replace(/\\/g, '/')
const runDir = (): string => join(root, '.jig', 'runs', 'feat_status-x')
const journalText = (): string => readFileSync(join(runDir(), 'task-status.tsv'), 'utf8')
const pageText = (): string => readFileSync(join(runDir(), 'task-status.html'), 'utf8')
const pageData = (page: string): unknown => JSON.parse(/<script type="application\/json" id="status">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? '')

interface DrawnPage {
  lang: string
  title: string
  html: string
}

const drawPage = (page: string): DrawnPage => {
  const data = /<script type="application\/json" id="status">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? ''
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1] ?? ''
  const app = { innerHTML: '' }
  const htmlElement = { lang: '' }
  const document = {
    title: '',
    documentElement: htmlElement,
    body: { classList: { toggle: () => false } },
    getElementById: (id: string) => (id === 'status' ? { textContent: data } : app),
    querySelector: () => ({ addEventListener: () => undefined }),
    querySelectorAll: () => [],
  }
  runInNewContext(script, { document, location: { pathname: '/task-status.html' }, localStorage: { getItem: () => null } })
  return { lang: htmlElement.lang, title: document.title, html: app.innerHTML }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'jig-task-status-'))
  execFileSync('git', ['init', '-q', '-b', 'feat/status-x'], { cwd: root })
  vi.stubEnv('CLAUDE_PROJECT_DIR', root)
  vi.useFakeTimers({ toFake: ['Date'] })
  stdout = []
  stderr = []
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    stdout.push(String(chunk))
    return true
  })
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr.push(String(chunk))
    return true
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

describe('jig task-status log', () => {
  it('appends one TSV row per call under a single header, flags in any order', async () => {
    expect(await taskStatus(0, 'log', 'start', 'Ship task-status', '--evidence', 'agent a1')).toBe(0)
    expect(await taskStatus(1, 'log', 'step', 'Build', '--result', 'active')).toBe(0)
    expect(await taskStatus(2, 'log', '--why', 'page draws itself', 'design', 'Use a JSON block', '--evidence', 'template.html:1', '--result', 'kept')).toBe(0)
    expect(await taskStatus(3, 'log', 'question', 'Dark theme default?', '--why', 'yes, the common choice', '--result', 'open')).toBe(0)

    const journal = `${slash(root)}/.jig/runs/feat_status-x/task-status.tsv\n`
    expect(stdout).toEqual([journal, journal, journal, journal])
    expect(journalText()).toBe(
      [
        HEADER,
        `${minutes(0)}\tstart\tShip task-status\t\tagent a1\t`,
        `${minutes(1)}\tstep\tBuild\t\t\tactive`,
        `${minutes(2)}\tdesign\tUse a JSON block\tpage draws itself\ttemplate.html:1\tkept`,
        `${minutes(3)}\tquestion\tDark theme default?\tyes, the common choice\t\topen`,
        '',
      ].join('\n'),
    )
  })

  it('keeps every cell on one line and Windows paths byte for byte', async () => {
    const windowsPath = String.raw`C:\Users\me\new\table.ts:12`
    await taskStatus(0, 'log', 'fix\tphase', 'line one\nline two\r\nline three', '--why', 'tab\there', '--evidence', windowsPath, '--result', 'red\r')

    const lines = journalText().split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]?.split('\t')).toEqual([minutes(0), 'fix phase', 'line one line two line three', 'tab here', windowsPath, 'red'])
    expect(parseJournal(journalText())).toEqual([
      { ts: minutes(0), phase: 'fix phase', decision: 'line one line two line three', why: 'tab here', evidence: windowsPath, result: 'red' },
    ])
  })

  it('reads a journal saved with CRLF line endings or extra cells', () => {
    const text = `${HEADER}\r\n${minutes(0)}\tstep\tBuild\t\t\tdone\r\n${minutes(1)}\tdesign\tA\tB\tC\tkept\textra\r\n`
    expect(parseJournal(text)).toEqual([
      { ts: minutes(0), phase: 'step', decision: 'Build', why: '', evidence: '', result: 'done' },
      { ts: minutes(1), phase: 'design', decision: 'A', why: 'B', evidence: 'C', result: 'kept extra' },
    ])
  })

  it.each([
    { args: ['log', 'step'], message: /usage: task-status log <phase> <decision>/ },
    { args: ['log', 'step', 'Build', 'extra'], message: /usage: task-status log/ },
    { args: ['log', 'step', 'Build', '--because', 'x'], message: /unknown option --because/ },
    { args: ['log', 'step', 'Build', '--why'], message: /--why needs a value/ },
    { args: ['log', '\t', 'Build'], message: /usage: task-status log/ },
    { args: ['ask', 'Q?', 'yes'], message: /unknown task-status subcommand ask/ },
    { args: ['plan'], message: /usage: task-status plan <step>/ },
    { args: ['plan', 'Build', '\t'], message: /usage: task-status plan <step>/ },
    { args: ['plan', 'Build', '--result', 'done'], message: /usage: task-status plan <step>/ },
  ])('exits 2 on $args without writing', async ({ args, message }) => {
    expect(await taskStatus(0, ...args)).toBe(2)
    expect(stderr.at(-1)).toMatch(message)
    expect(existsSync(join(runDir(), 'task-status.tsv'))).toBe(false)
  })
})

describe('jig task-status plan', () => {
  const stepRows = (): string[][] =>
    parseJournal(journalText())
      .filter((row) => row.phase === 'step')
      .map(({ decision, result }) => [decision, result])

  it('declares the steps up front as todo and keeps the state of steps the run already has', async () => {
    await taskStatus(0, 'log', 'start', 'Ship')
    await taskStatus(1, 'plan', 'Plan', 'Build', 'MR !1', 'MR !2')
    await taskStatus(2, 'log', 'step', 'Plan', '--result', 'done')
    stdout = []
    expect(await taskStatus(3, 'plan', 'Plan', 'Verify', 'Verify')).toBe(0)

    expect(stdout).toEqual([`${slash(root)}/.jig/runs/feat_status-x/task-status.tsv\n`])
    expect(stepRows()).toEqual([
      ['Plan', 'todo'],
      ['Build', 'todo'],
      ['MR !1', 'todo'],
      ['MR !2', 'todo'],
      ['Plan', 'done'],
      ['Verify', 'todo'],
    ])

    await taskStatus(4, 'open', '--no-browser')
    const drawn = drawPage(pageText())
    expect(drawn.html).toContain('1<small> / 5 steps done</small>')
    expect(drawn.html).toContain('<li class="todo"><i class="dot todo"></i><div>Build<small>todo</small></div></li>')

    await taskStatus(5, 'log', 'step', 'Build', '--result', 'active')
    await taskStatus(6, 'log', 'step', 'MR !2', '--result', 'skip: not needed')
    await taskStatus(7, 'log', 'start', 'Ship again')
    await taskStatus(8, 'plan', 'Plan')
    expect(stepRows().at(-1)).toEqual(['Plan', 'todo'])

    await taskStatus(9, 'open', '--no-browser')
    const next = drawPage(pageText())
    expect(next.html).toContain('0<small> / 4 steps done</small>')
    expect(next.html).toContain('<li class="active"><i class="dot active"></i><div>Build<small>active · from run: Ship</small></div></li>')
    expect(next.html).toContain('<li class="todo"><i class="dot todo"></i><div>Verify<small>todo · from run: Ship</small></div></li>')
    expect(/<ol class="line"[\s\S]*?<\/ol>/.exec(next.html)?.[0]).not.toContain('MR !2')
  })

  it('prints the state the page draws as JSON for a runner', async () => {
    await taskStatus(0, 'log', 'start', 'Ship')
    await taskStatus(1, 'plan', 'Plan', 'Build')
    await taskStatus(2, 'log', 'step', 'Build', '--result', 'active')
    await taskStatus(3, 'log', 'start', 'Ship again')
    await taskStatus(4, 'plan', 'Plan')
    await taskStatus(5, 'log', 'step', 'Plan', '--result', 'done')
    await taskStatus(6, 'log', 'question', 'Keep the old API?', '--why', 'two callers outside', '--result', 'open')
    await taskStatus(7, 'log', 'fix', 'guard null', '--evidence', 'test green', '--result', 'kept')
    stdout = []
    expect(await taskStatus(8, '--json')).toBe(0)

    expect(JSON.parse(stdout.join(''))).toMatchObject({
      branch: 'feat_status-x',
      title: 'Ship again',
      updatedAt: minutes(7),
      steps: [
        { title: 'Build', status: 'active', carried: true },
        { title: 'Plan', status: 'done', result: 'done' },
      ],
      openQuestions: [{ question: 'Keep the old API?', why: 'two callers outside' }],
      decisions: [{ phase: 'fix', decision: 'guard null', evidence: 'test green', result: 'kept', at: minutes(7) }],
    })
  })

  it('leaves skipped and superseded steps out of the count', async () => {
    await taskStatus(0, 'log', 'start', 'Ship')
    await taskStatus(1, 'plan', 'Plan', 'Build', 'MR !1', 'MR !2', 'Verify')
    await taskStatus(3, 'log', 'step', 'Plan', '--result', 'done')
    await taskStatus(4, 'log', 'step', 'MR !2', '--result', 'superseded: folded into MR !1')
    await taskStatus(5, 'log', 'step', 'Verify', '--result', 'skip: no UI change')
    await taskStatus(6, 'open', '--no-browser')

    const drawn = drawPage(pageText())
    expect(drawn.html).toContain('1<small> / 3 steps done</small>')
    expect(drawn.html).toContain('<li class="skipped"><i class="dot skipped"></i><div>MR !2<small>superseded: folded into MR !1</small></div></li>')
    expect(drawn.html).toContain('<li class="skipped"><i class="dot skipped"></i><div>Verify<small>skip: no UI change</small></div></li>')
    expect(drawn.html.match(/<i class="(done|todo|active|blocked)" title=/g)).toHaveLength(3)
  })
})

describe('jig task-status open', () => {
  it('joins host events and runner assignments by agent within one run, without filling gaps', async () => {
    await taskStatus(0, 'agent', 'start', 'child', 'Previous run', '--effort', 'medium')
    await taskStatus(1, 'log', 'start', 'Ship')
    expect(await taskStatus(2, 'agent', 'start', 'lead', 'Review')).toBe(0)
    const input = { cwd: root, session_id: 's', agent_id: 'child', agent_type: 'reader', parent_agent_id: 'lead' }
    vi.setSystemTime(minutes(3))
    await handleHook('subagent-stop', JSON.stringify({ ...input, agent_id: 'earlier-run' }), process.env)
    await handleHook('subagent-start', JSON.stringify({ ...input, prompt: 'private' }), process.env)
    await taskStatus(4, 'agent', 'start', 'child', 'Inspect </script>')
    vi.setSystemTime(minutes(5))
    await handleHook('subagent-stop', JSON.stringify({ ...input, agent_model: 'child-model', agent_effort: 'high' }), process.env)
    expect(await taskStatus(6, 'agent', 'stop', 'lead')).toBe(0)
    await taskStatus(7, '--json')
    expect(JSON.parse(stdout.at(-1) ?? '').agents).toEqual([
      { id: 'lead', responsibility: 'Review', startedAt: minutes(2), stoppedAt: minutes(6) },
      { id: 'child', parent: 'lead', responsibility: 'Inspect </script>', startedAt: minutes(3), stoppedAt: minutes(5), model: 'child-model', effort: 'high' },
    ])
    expect(journalText()).not.toContain('private')
    await taskStatus(8, 'open', '--lang', 'ru', '--no-browser')
    const { html } = drawPage(pageText())
    expect(html).toMatch(/Агенты[\s\S]*Review[\s\S]*<ol>[\s\S]*Inspect &lt;\/script&gt;[\s\S]*child-model[\s\S]*high/)
  })

  it('builds the page from the TSV on demand and prints its path', async () => {
    await taskStatus(0, 'log', 'start', 'Ship </script><b>')
    await taskStatus(1, 'log', 'step', 'Plan', '--result', 'done')
    await taskStatus(2, 'log', 'step', 'Build', '--result', 'active')
    await taskStatus(3, 'log', 'question', 'Dark theme default?', '--why', 'yes', '--result', 'open')
    expect(existsSync(join(runDir(), 'task-status.html'))).toBe(false)

    stdout = []
    expect(await taskStatus(4, 'open', '--no-browser')).toBe(0)
    expect(stdout).toEqual([`${slash(root)}/.jig/runs/feat_status-x/task-status.html\n`])
    expect(pageData(pageText())).toEqual({
      branch: 'feat_status-x',
      journal: `${slash(root)}/.jig/runs/feat_status-x/task-status.tsv`,
      builtAt: minutes(4),
      lang: 'en',
      rows: parseJournal(journalText()),
    })

    const drawn = drawPage(pageText())
    expect(drawn.title).toBe('Ship </script><b>')
    expect(drawn.html).toContain('1<small> / 2 steps done</small>')
    expect(drawn.html).toContain('Open questions <span class="pill accent">1</span>')
    expect(drawn.html).toContain('<textarea class="reply" rows="2" placeholder="Your answer" aria-label="Answer to: Dark theme default?" hidden></textarea>')
    expect(drawn.html).toContain('<button class="copy" type="button">Copy answers</button>')
  })

  it('rebuilds the page with rows logged after the last open', async () => {
    await taskStatus(0, 'log', 'start', 'Ship')
    await taskStatus(1, 'open', '--no-browser')
    await taskStatus(2, 'log', 'design', 'Later decision')
    await taskStatus(3, 'open', '--no-browser')

    expect(pageData(pageText())).toMatchObject({ builtAt: minutes(3), rows: [{ decision: 'Ship' }, { decision: 'Later decision' }] })
  })

  it.each([
    { lang: 'ru', label: 'Открытые вопросы', foreign: 'Open questions' },
    { lang: 'en', label: 'Open questions', foreign: 'Открытые вопросы' },
  ])('draws $lang labels from --lang', async ({ lang, label, foreign }) => {
    await taskStatus(0, 'log', 'question', 'Какой хостинг?', '--why', 'glab')
    await taskStatus(1, 'open', '--no-browser', '--lang', lang)

    const drawn = drawPage(pageText())
    expect(drawn.lang).toBe(lang)
    expect(drawn.html).toContain(label)
    expect(drawn.html).not.toContain(foreign)
  })

  it('exits 1 without a journal and 2 on a wrong --lang', async () => {
    expect(await taskStatus(0, 'open', '--no-browser')).toBe(1)
    expect(stderr.at(-1)).toMatch(/^jig: no task-status journal for branch feat_status-x/)
    expect(await taskStatus(0, 'path')).toBe(1)

    await taskStatus(0, 'log', 'start', 'Ship')
    expect(await taskStatus(1, 'open', '--lang', 'de')).toBe(2)
    expect(await taskStatus(1, 'open', '--browser')).toBe(2)
    expect(stderr.at(-1)).toMatch(/usage: task-status open \[--lang en\|ru\] \[--no-browser\]/)
  })
})

describe('the active journal', () => {
  it('names the run for session-start only while the last row is younger than 12 hours', async () => {
    await taskStatus(0, 'log', 'start', 'Ship task-status')
    await taskStatus(2, 'log', 'step', 'Build', '--result', 'active')

    const journal = `${slash(root)}/.jig/runs/feat_status-x/task-status.tsv`
    expect(activeRunContext(root, new Date(minutes(3)))).toBe(`jig: task-status run "Ship task-status", last row step: "Build", journal ${journal}`)
    expect(activeRunContext(root, new Date(minutes(2 + 12 * 60)))).toBeUndefined()
  })

  it('takes gate rows only while a journal is active', async () => {
    expect(logToActiveJournal(root, { phase: 'gate', decision: 'gate unresolved' }, new Date(minutes(0)))).toBe(false)
    expect(existsSync(join(runDir(), 'task-status.tsv'))).toBe(false)

    await taskStatus(0, 'log', 'start', 'Ship')
    expect(logToActiveJournal(root, { phase: 'gate', decision: 'gate unresolved', why: 'no new edits' }, new Date(minutes(1)))).toBe(true)
    expect(parseJournal(journalText()).at(-1)).toEqual({ ts: minutes(1), phase: 'gate', decision: 'gate unresolved', why: 'no new edits', evidence: '', result: '' })
  })
})
