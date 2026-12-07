import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { leaks, roleHash, targetStatus, type RoleTarget } from '../evals/roles.mjs'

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
})
