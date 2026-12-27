import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ADAPTERS, resolveAdapter } from '../src/adapters'
import { readJournal } from '../src/core/journal'
import { readState } from '../src/core/state'
import { dispatch, handleHook, type EventBase, type JigEvent } from '../src/hook/dispatch'

const REPO = resolve(__dirname, '..')
const HEAD = 'jig edit gates:'
const SUPPRESSION = /only a human adds suppressions/
const COMMENT = /comment/
const NEW_TEST = /test case/

type Step = [hook: string, input: Record<string, unknown>]

let project: string

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'jig-brief-'))
})

afterEach(() => {
  rmSync(project, { recursive: true, force: true })
})

const setRules = (rules: Record<string, string>): void => {
  mkdirSync(join(project, '.jig'), { recursive: true })
  writeFileSync(join(project, '.jig', 'config.jsonc'), JSON.stringify({ rules }))
}

const run = (agent: string, name: string, input: Record<string, unknown>, role?: string): Promise<string> =>
  handleHook(
    name,
    JSON.stringify({ session_id: 'brief', conversationId: 'brief', cwd: project, ...input }),
    { JIG_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: REPO, ...(role === undefined ? {} : { JIG_ROLE: role }) },
    resolveAdapter(agent),
  )

const start = (source = 'startup', role?: string): Promise<string> => run('claude', 'session-start', { source }, role)

const spawned = (agentType: string, role?: string): Promise<string> =>
  run('claude', 'subagent-start', { agent_id: `a-${agentType}`, agent_type: agentType }, role)

const briefsIn = async (host: string, steps: readonly Step[]): Promise<number[]> => {
  const counts: number[] = []
  for (const [name, input] of steps) counts.push((await run(host, name, input)).split(HEAD).length - 1)
  return counts
}

describe('the edit gates are named before the first edit', () => {
  it.each([
    ['all gates on', {}, true, true],
    ['comment gate off', { 'jig/comments': 'off' }, false, true],
    ['test gate off', { 'jig/tests': 'off' }, true, false],
    ['both off', { 'jig/comments': 'off', 'jig/tests': 'off' }, false, false],
  ])('%s', async (_name, rules, comments, tests) => {
    setRules(rules)
    for (const output of [await start(), await spawned('general-purpose')]) {
      const { additionalContext } = JSON.parse(output).hookSpecificOutput as { additionalContext: string }
      expect(additionalContext).toMatch(SUPPRESSION)
      expect(COMMENT.test(additionalContext)).toBe(comments)
      expect(NEW_TEST.test(additionalContext)).toBe(tests)
      expect(additionalContext.length).toBeLessThan(400)
    }
  })

  it('comes back when the context is lost, not when the transcript still holds it', async () => {
    for (const source of ['startup', 'clear', 'compact']) expect(await start(source), source).toContain(HEAD)
    for (const source of ['resume', 'fork']) expect(await start(source), source).not.toContain(HEAD)
  })

  it('skips jig roles without an edit tool, and keeps it for a helper such a role spawns', async () => {
    expect(await spawned('jig:finder')).toBe('')
    expect(await start('startup', 'finder')).not.toContain(HEAD)
    expect(await spawned('jig:implementer')).toContain(HEAD)
    expect(await start('startup', 'implementer')).toContain(HEAD)
    expect(await spawned('general-purpose', 'planner')).toContain(HEAD)
  })
})

describe('every host gets it once per agent, on the first event it reads context from', () => {
  const read = { tool_name: 'Read', tool_input: { file_path: 'a.txt' }, toolCall: { id: 'r', name: 'read_file', args: { Path: 'a.txt' } } }
  const sub = { agent_id: 'a1', agent_type: 'worker' }
  const child = { session_id: 'child', conversationId: 'child' }
  const ignoredStarts: Step[] = [['session-start', {}], ['subagent-start', sub]]

  const HOSTS: Record<string, { ignored?: Step[]; session: Step; subagent: Step }> = {
    claude: { session: ['session-start', { source: 'startup' }], subagent: ['subagent-start', sub] },
    codex: { session: ['session-start', { source: 'startup' }], subagent: ['subagent-start', sub] },
    opencode: { session: ['session-start', { source: 'startup' }], subagent: ['session-start', { ...child, source: 'startup' }] },
    agy: { session: ['session-start', {}], subagent: ['session-start', child] },
    grok: { ignored: ignoredStarts, session: ['touch', read], subagent: ['touch', { ...child, ...read }] },
  }

  it.each(Object.keys(ADAPTERS))('%s', async (name) => {
    const host = HOSTS[name]
    if (host === undefined) throw new Error(`add ${name} to HOSTS`)
    expect(await briefsIn(name, host.ignored ?? [])).toEqual((host.ignored ?? []).map(() => 0))
    for (const first of [host.session, host.subagent]) {
      const same = first[1]
      const later: Step[] = [['touch', { ...same, ...read }], ['touch', { ...same, ...read }], ['pre-invocation', { ...same, invocationNum: 1 }]]
      expect(await briefsIn(name, [first, ...later])).toEqual([1, 0, 0, 0])
    }
  })

  it('returns after a compaction once, also where the host starts no session for it', async () => {
    expect(await briefsIn('grok', [['touch', read], ['compact', {}], ['touch', read], ['touch', read]])).toEqual([1, 0, 1, 0])
    for (const source of ['new', 'clear']) {
      expect(await briefsIn('grok', [['session-start', { source }], ['touch', read], ['touch', read]]), source).toEqual([0, 1, 0])
    }
    const compacted: Step[] = [['session-start', { source: 'compact' }], ['compact', {}], ['touch', read]]
    expect(await briefsIn('claude', [['session-start', { source: 'startup' }], ...compacted])).toEqual([1, 1, 0, 0])
    for (const name of ['claude', 'codex']) {
      const agent = { agent_id: `sub-${name}`, agent_type: 'worker' }
      const inSubagent: Step[] = [['subagent-start', agent], ['compact', agent], ['touch', { ...agent, ...read }], ['touch', { ...agent, ...read }]]
      expect(await briefsIn(name, inSubagent), name).toEqual([1, 0, 1, 0])
    }
  })

  it('trusts the transcript of a resumed session whose jig state is gone, and briefs one that never had it', async () => {
    for (const [name, source] of [['claude', 'resume'], ['grok', 'load']] as const) {
      const gone = { session_id: `gone-${name}` }
      expect(await briefsIn(name, [['session-start', { ...gone, source }], ['touch', { ...gone, ...read }]]), name).toEqual([0, 0])
    }
    expect(await briefsIn('grok', [['user-prompt-submit', { prompt: 'hi' }], ['session-start', { source: 'load' }], ['touch', read]])).toEqual([0, 0, 1])
  })

  it('comes with a first shell call that names no path, in a project without a config', async () => {
    const shell: Step = ['post-shell', { tool_name: 'Bash', tool_input: { command: 'date' }, tool_use_id: 't' }]
    expect(await briefsIn('grok', [shell, shell])).toEqual([1, 0])
  })

  it('comes once when the first tool calls of an agent end in parallel', async () => {
    const hook = (): Promise<string> =>
      new Promise((done, fail) => {
        const child = spawn(process.execPath, [join(REPO, 'bin', 'jig.mjs'), 'hook', 'touch', '--agent', 'grok'], { env: { ...process.env, JIG_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: REPO } })
        let out = ''
        child.stdout.on('data', (chunk) => (out += String(chunk)))
        child.on('error', fail)
        child.on('close', () => done(out))
        child.stdin.end(JSON.stringify({ session_id: 'parallel', cwd: project, ...read }))
      })
    const outputs = await Promise.all(Array.from({ length: 8 }, hook))
    expect(outputs.filter((output) => output.includes(HEAD))).toHaveLength(1)
  })
})

describe('a failure of the storage of the brief changes nothing but the brief', () => {
  const BRIEF_LINE = /^(jig edit gates:|- (check suppression|comment added|new test case))/
  const claims = (): string => join(project, '.jig', 'cache', 'gates')

  const FAILURES: Record<string, () => void> = {
    'the claim folder is a file': () => {
      rmSync(claims(), { recursive: true, force: true })
      writeFileSync(claims(), '')
    },
    'a claim cannot be removed': () => {
      if (!existsSync(claims())) return
      for (const session of readdirSync(claims())) {
        for (const claim of readdirSync(join(claims(), session))) {
          rmSync(join(claims(), session, claim), { recursive: true })
          mkdirSync(join(claims(), session, claim, 'held'), { recursive: true })
        }
      }
    },
  }

  const EVENTS: Record<string, { event: JigEvent; agentId?: string }> = {
    start: { event: { kind: 'session-start', source: 'startup' } },
    resume: { event: { kind: 'session-start', source: 'resume' } },
    clear: { event: { kind: 'session-start', source: 'clear' } },
    'start after a compaction': { event: { kind: 'session-start', source: 'compact' } },
    compaction: { event: { kind: 'compact' } },
    'compaction in a subagent': { event: { kind: 'compact' }, agentId: 'a1' },
    'subagent start': { event: { kind: 'subagent-start', agentId: 'a1', agentType: 'worker' } },
    'first tool event': { event: { kind: 'touch', paths: ['other/a.txt'], read: true } },
  }

  const play = async (startContext: EventBase['startContext'], fail: () => void, { event, agentId }: { event: JigEvent; agentId?: string }) => {
    rmSync(project, { recursive: true, force: true })
    mkdirSync(join(project, '.git'), { recursive: true })
    setRules({})
    writeFileSync(join(project, '.oxlintrc.json'), '{}')
    for (const dir of ['pkg', 'other']) {
      mkdirSync(join(project, dir))
      writeFileSync(join(project, dir, 'AGENTS.md'), `Rule of ${dir}.\n`)
    }
    const send = (step: JigEvent, agent?: string) => {
      const at = step.kind === 'touch' ? { ...step, paths: step.paths.map((path) => join(project, path)) } : step
      const base: EventBase = { sessionId: 's', projectRoot: project, cwd: project, role: 'implementer', ...(startContext && { startContext }), ...(agent && { agentId: agent }) }
      return dispatch(at, base, REPO)
    }
    await send({ kind: 'subagent-start', agentId: 'a1', agentType: 'worker' })
    for (const agent of [undefined, 'a1']) await send({ kind: 'touch', paths: ['pkg/a.txt'], read: true }, agent)
    fail()
    const outcome = await send(event, agentId)
    const later = await send({ kind: 'touch', paths: ['pkg/a.txt'], read: true }, agentId)
    const lines = outcome.type === 'context' ? outcome.text.split('\n').filter((line) => !BRIEF_LINE.test(line)) : []
    const { toldRules, toldWorktrees, launchDir, turn } = readState(project, 's') ?? {}
    const failures = readJournal(project).filter((entry) => entry.kind === 'hook-failure').length
    return { rest: { lines, toldRules, toldWorktrees, launchDir, turn }, failures, repeated: later.type === 'context' && later.text.includes(HEAD) }
  }

  const CASES = Object.keys(EVENTS).flatMap((name) => Object.keys(FAILURES).flatMap((failure) => [true, false].map((takes) => ({ name, failure, takes }))))

  it.each(CASES)('$name, $failure, host takes start context: $takes', async ({ name, failure, takes }) => {
    const step = EVENTS[name]
    const fail = FAILURES[failure]
    if (step === undefined || fail === undefined) throw new Error('unknown case')
    const without = await play(undefined, fail, step)
    const played = await play({ session: takes, subagent: takes }, fail, step)
    expect(played.rest).toEqual(without.rest)
    expect(played.repeated).toBe(false)
    if (failure === 'the claim folder is a file') expect(played.failures).toBeGreaterThan(without.failures)
  })
})
