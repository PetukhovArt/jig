import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { git } from '../src/core/git'
import { runCorrect } from '../src/correct/inputs'
import { projectSlug } from '../src/review/cost'

let projectRoot: string
let configDir: string

const line = (fields: Record<string, unknown>): string =>
  JSON.stringify({ type: 'user', sessionId: 'abcdef12-0000', timestamp: new Date().toISOString(), ...fields })

const commit = (message: string): void => {
  expect(git(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', message], projectRoot).ok).toBe(true)
}

beforeEach(() => {
  projectRoot = mkdtempSync(join(tmpdir(), 'jig-correct-'))
  configDir = mkdtempSync(join(tmpdir(), 'jig-correct-host-'))
  vi.stubEnv('CLAUDE_PROJECT_DIR', projectRoot)
  vi.stubEnv('CLAUDE_CONFIG_DIR', configDir)
  expect(git(['init', '-q', '-b', 'main'], projectRoot).ok).toBe(true)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(projectRoot, { recursive: true, force: true })
  rmSync(configDir, { recursive: true, force: true })
})

describe('jig correct inputs', () => {
  it('collects reverts and only the follow-up messages the user typed in this repository', () => {
    commit('feat: export')
    commit('Revert "feat: export"')
    commit('fixup! feat: filter')
    const sessions = join(configDir, 'projects', projectSlug(projectRoot))
    mkdirSync(sessions, { recursive: true })
    writeFileSync(
      join(sessions, 's.jsonl'),
      [
        line({ message: { role: 'user', content: 'Build the export' }, turnPosition: { promptIndex: 1 } }),
        line({ message: { role: 'user', content: 'No, use the shared Button, not a raw <button>' }, turnPosition: { promptIndex: 2 } }),
        line({ message: { role: 'user', content: [{ type: 'text', text: 'Again a duplicate section' }] }, turnPosition: { promptIndex: 3 } }),
        line({ message: { role: 'user', content: 'caveat' }, isMeta: true, turnPosition: { promptIndex: 4 } }),
        line({ message: { role: 'user', content: 'from a subagent' }, isSidechain: true }),
        line({ message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } }),
        line({ message: { role: 'user', content: '<command-name>/clear</command-name>' }, turnPosition: { promptIndex: 5 } }),
        line({ message: { role: 'user', content: 'scheduled' }, origin: { kind: 'task-notification' }, turnPosition: { promptIndex: 6 } }),
        line({ message: { role: 'user', content: 'too old' }, timestamp: '2020-01-01T10:00:00.000Z', turnPosition: { promptIndex: 7 } }),
        line({ message: { role: 'user', content: 'see <pasted_content id="x">long log</pasted_content> here' }, turnPosition: { promptIndex: 8 } }),
        '{ not json',
      ].join('\n'),
    )
    const later = new Date(Date.now() + 60_000).toISOString()
    writeFileSync(
      join(sessions, 's-resumed.jsonl'),
      line({ message: { role: 'user', content: 'Again a duplicate section' }, timestamp: later, turnPosition: { promptIndex: 3 } }),
    )
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    expect(runCorrect(['inputs'])).toBe(0)
    const path = String(write.mock.calls[0]?.[0]).split('\n')[0] ?? ''
    write.mockRestore()

    const [rework = '', messages = ''] = readFileSync(path, 'utf8').split("## The user's follow-up messages")
    expect(rework).toContain('Revert "feat: export"')
    expect(rework).toContain('fixup! feat: filter')
    expect(rework).not.toMatch(/ feat: export$/m)
    const texts = messages.split('\n').filter((entry) => entry.startsWith('- ')).map((entry) => entry.replace(/^- \S+ \S+: /, ''))
    expect(texts).toEqual(['No, use the shared Button, not a raw <button>', 'Again a duplicate section', 'see [pasted text] here'])
  })
})
