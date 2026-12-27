import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { formatOutcome, parseHookInput } from '../src/adapters/claude'
import { readJournal } from '../src/core/journal'
import { toSlash } from '../src/core/paths'
import { handleHook, type JigEvent, type Outcome } from '../src/hook/dispatch'

interface HookFixture {
  name: string
  files?: Record<string, string>
  input: Record<string, unknown>
  expected: { base: { sessionId: string; agentId?: string }; event: JigEvent }
}

const FIXTURES_DIR = join(__dirname, 'fixtures', 'hooks')
const PLUGIN_ROOT = resolve(tmpdir(), 'jig-plugin-root')

let project: string

const substitute = (value: unknown): unknown => {
  if (typeof value === 'string') return value.replaceAll('${PROJECT}', toSlash(project))
  if (Array.isArray(value)) return value.map(substitute)
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, substitute(entry)]))
  }
  return value
}

const env = (): NodeJS.ProcessEnv => ({ CLAUDE_PROJECT_DIR: project, CLAUDE_PLUGIN_ROOT: PLUGIN_ROOT })

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'jig-adapter-'))
})

afterAll(() => {
  rmSync(project, { recursive: true, force: true })
})

describe('stdin JSON to JigEvent', () => {
  const names = readdirSync(FIXTURES_DIR).filter((name) => name.endsWith('.json'))

  it.each(names)('%s', (name) => {
    const fixture = substitute(JSON.parse(readFileSync(join(FIXTURES_DIR, name), 'utf8'))) as HookFixture
    for (const [file, content] of Object.entries(fixture.files ?? {})) {
      mkdirSync(dirname(join(project, file)), { recursive: true })
      writeFileSync(join(project, file), content)
    }

    const parsed = parseHookInput(fixture.name, JSON.stringify(fixture.input), env())

    expect(parsed?.event).toEqual(fixture.expected.event)
    expect(parsed?.base).toEqual({
      ...fixture.expected.base,
      projectRoot: resolve(project),
      cwd: resolve(String(fixture.input['cwd'])),
    })
  })
})

describe('Outcome to stdout JSON', () => {
  const cases: [JigEvent['kind'], Outcome, string][] = [
    ['post-edit', { type: 'none' }, ''],
    ['pre-edit', { type: 'none' }, ''],
    [
      'pre-edit',
      { type: 'deny', reason: 'no' },
      '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"no"}}',
    ],
    ['post-edit', { type: 'context', text: 'a\nb' }, '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"a\\nb"}}'],
    ['session-start', { type: 'context', text: 't' }, '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"t"}}'],
    ['subagent-start', { type: 'context', text: 't' }, '{"hookSpecificOutput":{"hookEventName":"SubagentStart","additionalContext":"t"}}'],
    ['stop', { type: 'block', reason: 'fix types' }, '{"decision":"block","reason":"fix types"}'],
  ]

  it.each(cases)('%s %j', (kind, outcome, expected) => {
    expect(formatOutcome(kind, outcome)).toBe(expected)
  })
})

describe('hook input that cannot be read', () => {
  const inputs = ['', 'not json', '[]', 'null', '{"session_id":1}', '{"session_id":"s1","cwd":"."}']

  it.each(inputs)('%j gives an empty answer for every hook name', async (raw) => {
    const isSession = raw.includes('"s1"')
    for (const name of ['pre-edit', 'post-edit', 'unknown', ...(isSession ? [] : ['session-start'])]) {
      await expect(handleHook(name, raw, env())).resolves.toBe('')
    }
  })
})

describe('pre-edit and subagent-start through the adapter', () => {
  const TS_IGNORE = '@ts-' + 'ignore'

  const editInput = (sessionId: string, file: string, before: string, after: string): string =>
    JSON.stringify({
      session_id: sessionId,
      cwd: project,
      hook_event_name: 'PreToolUse',
      tool_name: 'Edit',
      tool_input: { file_path: file, old_string: before, new_string: after },
    })

  const reasonOf = (output: string): string | undefined =>
    output === '' ? undefined : (JSON.parse(output) as { hookSpecificOutput: { permissionDecisionReason: string } }).hookSpecificOutput.permissionDecisionReason

  it('denies a suppression at the file line where the edited text starts', async () => {
    const file = join(project, 'src', 'marker.ts')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, 'x\nx\nx\nconst marker = 1\n')

    const output = await handleHook('pre-edit', editInput('s-line', file, 'const marker = 1', `// ${TS_IGNORE}\nconst marker = 1`), env())

    expect(reasonOf(output)).toContain(`"${TS_IGNORE}" at src/marker.ts:4 silences a check`)
  })

  it('denies the first new test case and lets the same call pass', async () => {
    const file = join(project, 'src', 'sum.test.ts')
    writeFileSync(file, "it('adds', () => {})\n")
    const input = editInput('s-tests', file, "it('adds', () => {})", "it('adds', () => {})\nit('subtracts', () => {})")

    expect(reasonOf(await handleHook('pre-edit', input, env()))).toMatch(/^jig\/tests: the edit adds 1 test case/)
    expect(await handleHook('pre-edit', input, env())).toBe('')
  })

  it('asks the user before an edit turns a jig check off, and lets one that turns a check on through', async () => {
    const config = join(project, '.jig', 'config.local.jsonc')
    mkdirSync(dirname(config), { recursive: true })
    writeFileSync(config, '{ "tsc": true, "rules": { "jig/tests": "error" } }\n')
    const writeInput = (content: string): string =>
      JSON.stringify({ session_id: 's-guard', cwd: project, hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: config, content } })

    const asked = JSON.parse(await handleHook('pre-edit', writeInput('{ "tsc": false, "rules": { "jig/tests": "off" } }\n'), env())) as {
      hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string }
    }
    expect(asked.hookSpecificOutput.permissionDecision).toBe('ask')
    expect(asked.hookSpecificOutput.permissionDecisionReason).toContain('tsc turned false, rules.jig/tests turned off')
    expect(await handleHook('pre-edit', writeInput('{ "tsc": true, "eslint": true, "rules": { "jig/tests": "error" } }\n'), env())).toBe('')
  })

  it('journals a subagent start with agent file paths cut to agent names', async () => {
    const input = JSON.stringify({
      session_id: 's-sub',
      cwd: project,
      hook_event_name: 'SubagentStart',
      agent_id: 'ag-1',
      agent_type: 'general-purpose',
      prompt: 'Read /p/agents/finder.md, then hunt in src/a.ts',
    })

    await handleHook('subagent-start', input, env())
    const record = readJournal(project).find((entry) => entry.kind === 'subagent-start')
    expect(record).toMatchObject({ agent: 'ag-1', rule: 'general-purpose', message: 'Read agent jig:finder, then hunt in src/a.ts' })
  })
})


describe('a jig role report ends with STATUS and a json block that matches its schema', () => {
  const REPO = resolve(__dirname, '..')
  const roleEnv = (role?: string): NodeJS.ProcessEnv => ({ ...env(), CLAUDE_PLUGIN_ROOT: REPO, ...(role === undefined ? {} : { JIG_ROLE: role }) })
  const block = (data: Record<string, unknown>): string => `\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``
  const COMMON = { status: 'done', summary: 'fixed src/a.ts:3', evidence: ['npm test: 12 passed'], notChecked: [], decisions: [], questions: [] }
  const FIXER = {
    ...COMMON,
    mr: { forge: 'gitlab', project: 'group/app', iid: 12 },
    threads: [{ thread: 'd1', decision: 'fix', detail: 'guarded the null at src/a.ts:3', reply: 'Fixed: the null is guarded at src/a.ts:3.', draft: false }],
  }
  const GOOD = `STATUS: done\n| thread | decision |\n| d1 | fix |\n\n${block(FIXER)}`
  const reasonOf = async (raw: string, name = 'subagent-stop', role?: string): Promise<string> => {
    const output = await handleHook(name, raw, roleEnv(role))
    return output === '' ? '' : (JSON.parse(output) as { decision: string; reason: string }).reason
  }
  const stopInput = (agentType: string, message: string, extra: Record<string, unknown> = {}): string =>
    JSON.stringify({ session_id: 's-stop', cwd: project, hook_event_name: 'SubagentStop', agent_id: 'ag-2', agent_type: agentType, last_assistant_message: message, stop_hook_active: false, ...extra })

  it('blocks a report without the status line or the block once, and passes a valid one or other agents', async () => {
    const reason = await reasonOf(stopInput('jig:fixer', 'I fixed it.'))
    expect(reason).toMatch(/^jig\/report: the first line is not `STATUS: /)
    expect(reason).toContain('no ```json block ends the report')
    expect(await reasonOf(stopInput('jig:fixer', 'I fixed it.', { stop_hook_active: true }))).toBe('')
    expect(await reasonOf(stopInput('jig:fixer', GOOD))).toBe('')
    expect(await reasonOf(stopInput('general-purpose', 'free text'))).toBe('')
  })

  it('names the field that breaks the role schema', async () => {
    const { threads: _threads, ...noThreads } = FIXER
    const badDecision = { ...FIXER, decisions: [{ decision: 'kept the old API', why: 'callers in two repos' }] }
    expect(await reasonOf(stopInput('jig:fixer', `STATUS: done\n${block(noThreads)}`))).toContain('$.threads: missing')
    expect(await reasonOf(stopInput('jig:fixer', `STATUS: done\n${block(badDecision)}`))).toContain('$.decisions[0].reversible: missing')
    expect(await reasonOf(stopInput('jig:fixer', `STATUS: issues\n${block(FIXER)}`))).toContain('differs from the STATUS line')
    expect(await reasonOf(stopInput('jig:fixer', `STATUS: question\n${block({ ...FIXER, status: 'question' })}`))).toContain('$.questions: expected at least 1 items')
  })

  it('reads a report sent through the handback tool from the transcript', async () => {
    const transcript = join(project, 'agent.jsonl')
    const call = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'SubagentHandback', input: { message: GOOD } }] } }
    writeFileSync(transcript, `${JSON.stringify({ type: 'user' })}\n${JSON.stringify(call)}\n`)
    expect(await reasonOf(stopInput('jig:fixer', 'Handed back.', { agent_transcript_path: transcript }))).toBe('')
  })

  it('checks a role run as a top-level session, named by JIG_ROLE', async () => {
    const stop = (message: string): string => JSON.stringify({ session_id: 's-role', cwd: project, hook_event_name: 'Stop', last_assistant_message: message, stop_hook_active: false })
    expect(await reasonOf(stop('Done.'), 'stop', 'fixer')).toContain('no ```json block ends the report')
    expect(await reasonOf(stop(`STATUS: done\n${block(COMMON)}`), 'stop', 'jig:fixer')).toContain('$.threads: missing')
    expect(await reasonOf(stop(GOOD), 'stop', 'fixer')).toBe('')
  })

  it('tells a role session its report contract when it starts, so the first report can pass', async () => {
    const start = JSON.stringify({ session_id: 's-role-start', cwd: project, hook_event_name: 'SessionStart', source: 'startup' })
    const context = (output: string): string => (output === '' ? '' : JSON.parse(output).hookSpecificOutput?.additionalContext ?? '')
    const told = context(await handleHook('session-start', start, roleEnv('jig:triage')))
    expect(told).toContain('runs role triage')
    expect(told).toMatch(/schema\/reports\/triage\.schema\.json: `status`.*`decisions` \(objects/)
    expect(context(await handleHook('session-start', start, roleEnv()))).not.toContain('runs role')
  })
})

describe('the implementer role is held to its limits by the hook, not by its prompt', () => {
  const run = async (name: string, input: Record<string, unknown>, role?: string): Promise<{ decision?: string; reason?: string; hookSpecificOutput?: { permissionDecision?: string; permissionDecisionReason?: string } }> => {
    const output = await handleHook(name, JSON.stringify({ session_id: 's-role-guard', cwd: project, ...input }), { ...env(), ...(role === undefined ? {} : { JIG_ROLE: role }) })
    return output === '' ? {} : JSON.parse(output)
  }
  const shell = (command: string, agentType?: string) => ({ tool_name: 'Bash', tool_input: { command }, tool_use_id: 't1', ...(agentType === undefined ? {} : { agent_id: 'ag-9', agent_type: agentType }) })

  it('denies push and forge posts for a subagent or a session of the role, and lets other agents and commands through', async () => {
    expect((await run('pre-shell', shell('git add -A && git push origin feat', 'jig:implementer'))).hookSpecificOutput?.permissionDecision).toBe('deny')
    expect((await run('pre-shell', shell('gh pr create --fill'), 'jig:implementer')).hookSpecificOutput?.permissionDecisionReason).toMatch(/^jig\/role: /)
    expect(await run('pre-shell', shell('glab mr merge 12'), 'implementer')).toHaveProperty('hookSpecificOutput.permissionDecision', 'deny')
    expect(await run('pre-shell', shell('git commit -m "x" && npm test', 'jig:implementer'))).toEqual({})
    expect(await run('pre-shell', shell('git push origin feat', 'jig:fixer'))).toEqual({})
    expect(await run('pre-shell', shell('git push origin feat'))).toEqual({})
  })

  it('lets learning-triage read the forge but never commit or post', async () => {
    expect(await run('pre-shell', shell('gh issue create --title x --body y', 'jig:learning-triage'))).toHaveProperty('hookSpecificOutput.permissionDecision', 'deny')
    expect(await run('pre-shell', shell('git commit -qm rule'), 'learning-triage')).toHaveProperty('hookSpecificOutput.permissionDecision', 'deny')
    expect(await run('pre-shell', shell('gh issue list --search "report hook"', 'jig:learning-triage'))).toEqual({})
  })

  it('refuses to start the role on a brief that holds hidden scenarios', async () => {
    const spawn = (prompt: string, type = 'jig:implementer') => ({ tool_name: 'Agent', tool_input: { subagent_type: type, prompt } })
    expect(await run('pre-spawn', spawn('Build the plan. HID-3: an empty title is rejected'))).toHaveProperty('hookSpecificOutput.permissionDecision', 'deny')
    expect(await run('pre-spawn', spawn('Build the plan. HP-1: a note is edited'))).toEqual({})
    expect(await run('pre-spawn', spawn('Check HID-3 too', 'jig:verifier'))).toEqual({})
    expect((await run('user-prompt-submit', { prompt: 'jig:hidden-scenarios\nEXC-9 ...' }, 'implementer')).decision).toBe('block')
    expect(await run('user-prompt-submit', { prompt: 'Build the plan card below.' }, 'implementer')).toEqual({})
  })
})
