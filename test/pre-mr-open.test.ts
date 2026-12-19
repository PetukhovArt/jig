import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { resolveAdapter } from '../src/adapters'
import { git } from '../src/core/git'
import { handleHook } from '../src/hook/dispatch'
import { preMr } from '../src/pre-mr/pre-mr'

let root: string

const gitIn = (...args: string[]) => {
  const result = git(['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], root)
  expect(result.ok, result.stderr).toBe(true)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'jig-open-'))
  gitIn('init', '-q', '-b', 'main')
  gitIn('commit', '--allow-empty', '-qm', 'base')
  gitIn('checkout', '-qb', 'feature')
  writeFileSync(join(root, 'a.ts'), 'export const a = 1\n')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

const run = (...args: string[]) => preMr(args, { cwd: root, io: { out: () => {}, err: () => {} } })
const shell = (command: string, agent = 'codex', mode = 'default', role?: string) => {
  const payload = agent === 'agy'
    ? { conversationId: 's', cwd: root, toolCall: { name: 'run_command', args: { CommandLine: command } } }
    : { session_id: 's', cwd: root, permission_mode: mode, tool_name: 'Bash', tool_input: { command } }
  const raw = (agent === 'codex' ? '\uFEFF' : '') + JSON.stringify(payload)
  return handleHook('pre-shell', raw, { JIG_PROJECT_DIR: root, JIG_ROLE: role }, resolveAdapter(agent))
}

it('guards creation across adapters after pre-mr fails, including with no project config', async () => {
  expect(await shell('gh pr create')).toBe('')
  expect(await shell('jig pre-mr main ; bash -lc "gh pr create"')).toContain('"deny"')
  expect(await shell('jig pre-mr main; gh pr create')).toContain('"deny"')
  expect(await shell('gh -R me/repo pr create', 'claude', 'default', 'implementer')).toContain('jig/role')
  expect(run('main', '--json')).toBe(1)
  for (const agent of ['claude', 'codex', 'opencode', 'grok', 'agy']) {
    const decision = agent === 'claude' ? 'ask' : 'deny'
    for (const command of ['gh pr create --fill', 'git status && glab mr create -y']) {
      const output = await shell(command, agent)
      expect(output).toContain('jig/pre-mr')
      expect(output).toContain(`"${decision}"`)
    }
    const tool = agent === 'agy'
      ? { conversationId: 's', toolCall: { name: 'create_merge_request', args: { source_branch: 'feature' } } }
      : { session_id: 's', tool_name: 'mcp__forge__create_pull_request', tool_input: { head: 'feature' } }
    const native = await handleHook('pre-shell', JSON.stringify({ cwd: root, ...tool }), { JIG_PROJECT_DIR: root }, resolveAdapter(agent))
    expect(native).toContain('"deny"')
  }
  expect(await shell('gh pr create', 'claude', 'bypassPermissions')).toContain('"deny"')
  expect(await shell('glab mr create', 'claude', 'default', 'implementer')).toContain('jig/role')
  expect(run('verdict', 'PASS', 'HP-1: test -> passed')).toBe(0)
  expect(await shell('gh pr create')).toContain('"deny"')
  expect(run('main', '--', 'a.ts')).toBe(0)
  expect(await shell('gh pr create')).toContain('without a path filter')
  expect(run('main')).toBe(0)
  expect(await shell('gh pr create')).toBe('')
  expect(run('verdict', '--report')).toBe(2)
  expect(await shell('glab mr create')).toContain('"deny"')
  expect(run('verdict', 'PASS', 'HP-1: test -> passed')).toBe(0)
  expect(run('main')).toBe(0)
  expect(() => run('missing-base')).toThrow('no merge base')
  expect(await shell('gh pr create')).toContain('"deny"')
  expect(run('main')).toBe(0)
  expect(run('verdict', 'PASS', 'HP-1: test -> failed')).toBe(1)
  expect(await shell('gh pr create')).toContain('"deny"')
})

it('keeps a failed verdict local to its source branch and creation commands', async () => {
  expect(run('verdict', 'FAIL', 'HP-1: test -> failed')).toBe(0)
  for (const command of [
    'gh pr view', 'glab mr list', 'gh issue create', 'git push', 'echo gh pr create', 'git commit -m "docs; gh pr create"',
    'gh pr create --help', 'gh api repos/me/repo/pulls', 'gh api --method POST repos/me/repo/pulls/1/comments',
  ]) {
    expect(await shell(command), command).toBe('')
  }
  for (const command of [
    `Set-Location -LiteralPath '${root}'; gh pr create`, 'gh -R owner/repo pr create --draft', '& "C:\\Program Files\\glab.exe" mr create', 'glab mr new', 'git push -o merge_request.create',
    'gh api repos/me/repo/pulls -f title=request', 'glab api -X POST projects/1/merge_requests', 'gh pr create --head HEAD',
    'bash -lc "glab mr create --fill"', 'pwsh -NoProfile -Command "gh pr create --fill"',
  ]) {
    expect(await shell(command), command).toContain('"deny"')
  }
  gitIn('checkout', '-qb', 'other')
  expect(await shell('gh pr create')).toBe('')
  expect(await shell('gh api repos/me/repo/pulls -H "Accept: application/json" -f head=feature')).toContain('"deny"')
  expect(await shell('git push -o merge_request.create origin feature')).toContain('"deny"')
  expect(await shell('gh pr create --head feature')).toContain('"deny"')
  expect(await shell('glab mr create --source-branch=feature')).toContain('"deny"')
})
