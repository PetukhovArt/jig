import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { git } from '../src/core/git'
import { policyFor } from '../src/policy/policy'
import { syncRules } from '../src/policy/sync'

const dirs: string[] = []

const run = (args: string[], cwd: string): string => {
  const result = git(args, cwd)
  if (!result.ok) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout
}

const write = (root: string, file: string, text: string): void => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), text)
}

const rule = (id: string, kind: string, paths: string, evidence: string, text: string): string =>
  `---\nid: ${id}\nkind: ${kind}\npaths: ["${paths}"]\nwhy: ${id} keeps dialogs alike\nevidence: [${evidence}]\n---\n\n${text}\n`

const repo = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'jig-policy-'))
  dirs.push(root)
  run(['init', '-q', '-b', 'main'], root)
  write(root, 'src/dialogs/Confirm.vue', '<template />\n')
  write(root, 'src/list/List.vue', '<template />\n')
  write(root, '.jig/rules/dialog-buttons.md', rule('dialog-buttons', 'ui', 'src/dialogs/**', 'src/dialogs/Confirm.vue:1', 'Primary action on the right.'))
  run(['add', '-A'], root)
  run(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init'], root)
  return root
}

const addPersonal = (root: string, file: string, text: string): void => {
  appendFileSync(join(root, '.git', 'info', 'exclude'), `\n${file}\n`)
  write(root, file, text)
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('jig policy', () => {
  it('returns a rule scoped to dialogs for a dialog file and nothing for another file', () => {
    const root = repo()
    expect(policyFor(root, 'ui', ['src/dialogs/Confirm.vue']).rules.map((found) => [found.id, found.source])).toEqual([['dialog-buttons', 'team']])
    expect(policyFor(root, 'ui', ['src/list/List.vue']).rules).toEqual([])
    expect(policyFor(root, 'architecture', ['src/dialogs/Confirm.vue']).rules).toEqual([])
  })

  it('gives a fresh worktree the personal rules of the main checkout', () => {
    const root = repo()
    addPersonal(root, '.jig/rules/mine.md', rule('short-labels', 'ui', 'src/**', 'src/list/List.vue', 'Labels of two words at most.'))
    const worktree = join(dirname(root), `${root.split(/[\\/]/).at(-1)}-wt`)
    dirs.push(worktree)
    run(['worktree', 'add', '-q', worktree], root)
    expect(policyFor(worktree, 'ui', ['src/list/List.vue']).rules.map((found) => [found.id, found.source])).toEqual([['short-labels', 'personal']])
  })

  it('keeps the team rule when a personal rule takes its id, and asks about the personal one', () => {
    const root = repo()
    addPersonal(root, '.jig/rules/my-dialogs.md', rule('dialog-buttons', 'ui', 'src/dialogs/**', 'src/dialogs/Confirm.vue', 'Primary action on the left.'))
    const policy = policyFor(root, 'ui', ['src/dialogs/Confirm.vue'])
    expect(policy.rules.map((found) => [found.id, found.source, found.text])).toEqual([['dialog-buttons', 'team', 'Primary action on the right.']])
    expect(policy.questions).toMatchObject([{ id: 'dialog-buttons', team: '.jig/rules/dialog-buttons.md', personal: '.jig/rules/my-dialogs.md' }])
  })

  it('leaves out a rule whose evidence is gone and names it stale', () => {
    const root = repo()
    rmSync(join(root, 'src/dialogs/Confirm.vue'))
    const policy = policyFor(root, 'ui', ['src/dialogs/Other.vue'])
    expect(policy.rules).toEqual([])
    expect(policy.stale).toEqual([{ id: 'dialog-buttons', file: '.jig/rules/dialog-buttons.md', missingEvidence: ['src/dialogs/Confirm.vue:1'] }])
  })
})

describe('jig rules sync', () => {
  it('writes each host form with the rule scope, and a second run changes nothing', () => {
    const root = repo()
    write(root, 'AGENTS.md', '# Project\n\nOwn text.\n')
    const rules = policyFor(root, 'all', ['src/dialogs/Confirm.vue']).rules
    expect(syncRules(root, rules).written).toEqual(['.claude/rules/jig-dialog-buttons.md', '.cursor/rules/jig-dialog-buttons.mdc', 'AGENTS.md'])
    expect(readFileSync(join(root, '.claude/rules/jig-dialog-buttons.md'), 'utf8')).toContain('paths:\n  - "src/dialogs/**"\n')
    expect(readFileSync(join(root, '.cursor/rules/jig-dialog-buttons.mdc'), 'utf8')).toContain('globs: src/dialogs/**\nalwaysApply: false')
    const agents = readFileSync(join(root, 'AGENTS.md'), 'utf8')
    expect(agents).toMatch(/^# Project\n\nOwn text\.\n\n<!-- jig:rules:start -->[\s\S]*### dialog-buttons[\s\S]*Applies to: `src\/dialogs\/\*\*`[\s\S]*<!-- jig:rules:end -->\n$/)
    expect(syncRules(root, rules)).toEqual({ written: [], removed: [], unchanged: 3 })
    expect(syncRules(root, [])).toEqual({ written: ['AGENTS.md'], removed: ['.claude/rules/jig-dialog-buttons.md', '.cursor/rules/jig-dialog-buttons.mdc'], unchanged: 0 })
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('# Project\n\nOwn text.\n')
  })
})
