import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ADAPTERS, resolveAdapter } from '../src/adapters'
import { handleHook } from '../src/hook/dispatch'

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
    const compacted: Step[] = [['session-start', { source: 'compact' }], ['compact', {}], ['touch', read]]
    expect(await briefsIn('claude', [['session-start', { source: 'startup' }], ...compacted])).toEqual([1, 1, 0, 0])
  })
})
