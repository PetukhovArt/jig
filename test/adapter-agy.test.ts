import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { agy, formatAgyOutcome, lastAssistantMessageIn, parseAgyHookInput } from '../src/adapters/agy'
import { installAgyPlugin, transformAgentForAgy, uninstallAgyPlugin } from '../src/adapters/agy-plugin'
import { resolvePluginRoot } from '../src/core/paths'
import { handleHook } from '../src/hook/dispatch'

const ROOT = resolve(__dirname, '..')
const dirs: string[] = []

const makeTemp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('agy hook adapter', () => {
  it('resolves PLUGIN_ROOT alongside CLAUDE_PLUGIN_ROOT', () => {
    expect(resolvePluginRoot({ PLUGIN_ROOT: '/opt/jig' })).toBe(resolve('/opt/jig'))
    expect(resolvePluginRoot({ CLAUDE_PLUGIN_ROOT: '/opt/claude-jig', PLUGIN_ROOT: '/opt/agy-jig' })).toBe(resolve('/opt/claude-jig'))
  })

  it('parses camelCase agy tool payloads into JigEvents', () => {
    const dir = makeTemp('jig-agy-parse-')
    const file = join(dir, 'src', 'app.ts')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(file, 'const a = 1\n')

    const edit = parseAgyHookInput(
      'pre-edit',
      JSON.stringify({
        conversationId: 'conv-1',
        cwd: dir,
        toolCall: { id: 'tc-1', name: 'edit_file', args: { Path: file, Target: 'const a = 1', Replacement: 'const a = 2' } },
      }),
      { JIG_PROJECT_DIR: dir },
    )
    expect(edit?.base.sessionId).toBe('conv-1')
    expect(edit?.event).toEqual({ kind: 'pre-edit', file: 'src/app.ts', edits: [{ before: 'const a = 1', after: 'const a = 2' }] })

    const multi = parseAgyHookInput(
      'pre-edit',
      JSON.stringify({
        conversationId: 'conv-1',
        cwd: dir,
        toolCall: {
          id: 'tc-2',
          name: 'edit_file',
          args: { Path: file, Edits: [{ Target: 'a', Replacement: 'b' }] },
        },
      }),
      { JIG_PROJECT_DIR: dir },
    )
    expect(multi?.event).toEqual({ kind: 'pre-edit', file: 'src/app.ts', edits: [{ before: 'a', after: 'b' }] })

    const shell = parseAgyHookInput(
      'pre-shell',
      JSON.stringify({
        conversationId: 'conv-1',
        cwd: dir,
        toolCall: { id: 'tc-3', name: 'run_command', args: { CommandLine: 'git push origin main' } },
      }),
      { JIG_PROJECT_DIR: dir },
    )
    expect(shell?.event).toEqual({ kind: 'pre-shell', callId: 'tc-3', command: 'git push origin main' })

    const spawn = parseAgyHookInput(
      'pre-spawn',
      JSON.stringify({
        conversationId: 'conv-1',
        cwd: dir,
        toolCall: { id: 'tc-4', name: 'invoke_subagent', args: { TypeName: 'implementer', Prompt: 'Check HID-1' } },
      }),
      { JIG_PROJECT_DIR: dir },
    )
    expect(spawn?.event).toEqual({ kind: 'pre-spawn', agentType: 'implementer', prompt: 'Check HID-1' })
  })

  it('prefers transcript_full.jsonl over truncated transcript.jsonl for Stop', () => {
    const dir = makeTemp('jig-agy-transcript-')
    const compact = join(dir, 'transcript.jsonl')
    const full = join(dir, 'transcript_full.jsonl')
    writeFileSync(compact, `${JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'STATUS: done (truncated)', truncated_fields: ['content'] })}\n`)
    writeFileSync(full, `${JSON.stringify({ type: 'PLANNER_RESPONSE', content: 'STATUS: done\n```json\n{"status":"done"}\n```' })}\n`)
    expect(lastAssistantMessageIn(compact)).toBe('STATUS: done\n```json\n{"status":"done"}\n```')
  })

  it('formats strict protojson outcomes per agy event type', () => {
    expect(JSON.parse(formatAgyOutcome('pre-shell', { type: 'deny', reason: 'no push' }))).toEqual({ decision: 'deny', reason: 'no push' })
    expect(JSON.parse(formatAgyOutcome('pre-edit', { type: 'ask', reason: 'confirm' }))).toEqual({ decision: 'ask', reason: 'confirm' })
    expect(JSON.parse(formatAgyOutcome('session-start', { type: 'context', text: 'hello' }))).toEqual({
      injectSteps: [{ systemMessage: { systemMessage: 'hello' } }],
    })
    expect(JSON.parse(formatAgyOutcome('pre-invocation', { type: 'block', reason: 'hidden' }))).toEqual({
      injectSteps: [{ errorMessage: { userMessage: 'hidden' } }],
      terminationBehavior: 'terminate',
    })
    expect(JSON.parse(formatAgyOutcome('stop', { type: 'block', reason: 'fix report' }))).toEqual({
      decision: 'continue',
      reason: 'fix report',
    })
    expect(formatAgyOutcome('post-edit', { type: 'context', text: 'buffered' })).toBe('')
  })

  it('buffers PostToolUse context and flushes it on PreInvocation', async () => {
    const dir = makeTemp('jig-agy-buffer-')
    const nested = join(dir, 'pkg')
    mkdirSync(join(dir, '.git'), { recursive: true })
    mkdirSync(nested, { recursive: true })
    writeFileSync(join(nested, 'AGENTS.md'), '# pkg rule\nUse strict mode.\n')
    writeFileSync(join(nested, 'index.ts'), 'export const x = 1\n')
    const env = { JIG_PROJECT_DIR: dir, PLUGIN_ROOT: ROOT }

    const touchOut = await handleHook(
      'touch',
      JSON.stringify({
        conversationId: 'conv-buf',
        cwd: dir,
        toolCall: { id: 'tc-read', name: 'read_file', args: { Path: join(nested, 'index.ts') } },
      }),
      env,
      agy,
    )
    expect(touchOut).toBe('')

    const preInvOut = await handleHook(
      'pre-invocation',
      JSON.stringify({
        conversationId: 'conv-buf',
        cwd: dir,
        invocationNum: 1,
      }),
      env,
      agy,
    )
    const parsed = JSON.parse(preInvOut) as { injectSteps: { systemMessage: { systemMessage: string } }[] }
    expect(parsed.injectSteps[0]?.systemMessage.systemMessage).toContain('Use strict mode.')

    const secondFlush = await handleHook(
      'pre-invocation',
      JSON.stringify({
        conversationId: 'conv-buf',
        cwd: dir,
        invocationNum: 2,
      }),
      env,
      agy,
    )
    expect(secondFlush).toBe('')
  })

  it('denies hidden scenarios when spawning implementer via invoke_subagent', async () => {
    const dir = makeTemp('jig-agy-spawn-')
    const out = await handleHook(
      'pre-spawn',
      JSON.stringify({
        conversationId: 'conv-spawn',
        cwd: dir,
        toolCall: { id: 'tc-s', name: 'invoke_subagent', args: { TypeName: 'implementer', Prompt: 'Verify HID-2' } },
      }),
      { JIG_PROJECT_DIR: dir, PLUGIN_ROOT: ROOT },
      agy,
    )
    expect(JSON.parse(out)).toMatchObject({ decision: 'deny' })
  })
})

describe('agy plugin installer', () => {
  it('transforms Claude agent frontmatter to agy-compatible model and tool arrays', () => {
    const input = [
      '---',
      'name: triage',
      'description: "routes a ticket."',
      'model: opus',
      'effort: high',
      'maxTurns: 60',
      'disallowedTools: Edit, MultiEdit, Write, NotebookEdit',
      'skills: [jig:worker]',
      '---',
      '',
      'Body text.',
    ].join('\n')
    const out = transformAgentForAgy(input)
    expect(out).toContain('model: pro')
    expect(out).toContain('disallowedTools: [edit_file, write_file]')
    expect(out).toContain('Body text.')
  })

  it('installs and uninstalls a standalone agy plugin directory', () => {
    const target = join(makeTemp('jig-agy-install-'), 'plugins', 'jig')
    installAgyPlugin(ROOT, target)
    expect(existsSync(join(target, 'plugin.json'))).toBe(true)
    expect(existsSync(join(target, 'hooks.json'))).toBe(true)
    expect(existsSync(join(target, 'bin', 'jig.mjs'))).toBe(true)
    expect(readFileSync(join(target, 'bin', 'jig.mjs'), 'utf8')).toBe(readFileSync(join(ROOT, 'bin', 'jig.mjs'), 'utf8'))
    expect(existsSync(join(target, 'agents', 'triage.md'))).toBe(true)
    expect(existsSync(join(target, 'skills', 'jig', 'SKILL.md'))).toBe(true)
    expect(readFileSync(join(target, 'agents', 'triage.md'), 'utf8')).toContain('model: pro')
    const writers = ['fixer', 'implementer', 'lite-implementer', 'poster', 'review-cycle-pass', 'review-runner']
    const delegates = ['implementer', 'planner', 'review-cycle-pass', 'review-runner']
    const readers = ['composer', 'design-judge', 'referee']
    for (const file of readdirSync(join(ROOT, 'agents')).filter((name) => name.endsWith('.md'))) {
      const role = file.slice(0, -3)
      const installed = readFileSync(join(target, 'agents', file), 'utf8')
      expect(installed, role).not.toMatch(/^disallowedTools:/m)
      const tools = /^tools: \[(.*)\]$/m.exec(installed)?.[1]?.split(', ') ?? []
      expect(tools, role).toContain('read_file')
      expect(tools.includes('edit_file'), role).toBe(writers.includes(role))
      expect(tools.includes('write_file'), role).toBe(writers.includes(role))
      expect(tools.includes('invoke_subagent'), role).toBe(delegates.includes(role))
      expect(tools.includes('run_command'), role).toBe(!readers.includes(role))
      expect(tools.includes('manage_task'), role).toBe(![...readers, 'lite-planner', 'lite-reviewer'].includes(role))
    }
    expect(uninstallAgyPlugin(target)).toBe(true)
    expect(existsSync(target)).toBe(false)
  })
})
