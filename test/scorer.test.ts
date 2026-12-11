import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { unsupportedKeywords } from '../src/core/json-schema'
import { loadScorer, SCORER_SCHEMA, scorerProblems, shouldSample, toLearningNote } from '../src/scorer/scorer'

const ROOT = resolve(__dirname, '..')
const BIN = join(ROOT, 'bin', 'jig.mjs')
const dirs: string[] = []

const temp = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-scorer-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const validScorer = (overrides = ''): string => `---
name: plan-grounding
description: Checks that plan decisions cite verified code
stages: [plan]
passingScore: 0.7
samplingRate: 25
model: sonnet
effort: medium
x-owner: factory
labels:
  - value: grounded
    score: 1
    description: Every decision cites verified files
    x-weight: 1
  - value: partial
    score: 0.5
    description: Some decisions lack citations
  - value: ungrounded
    score: 0
    description: Key claims contradict the codebase
${overrides}---
Evaluate whether every decision in the plan cites a file and line verified in the repository.
`

const runJig = (args: string[]): { status: number | null; stdout: string; stderr: string } => {
  const result = spawnSync(process.execPath, [BIN, ...args], { cwd: ROOT, encoding: 'utf8' })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

describe('declarative post-run scorers', () => {
  it('uses only JSON Schema keywords jig supports in schema/scorer.schema.json', () => {
    const schema: unknown = JSON.parse(readFileSync(join(ROOT, SCORER_SCHEMA), 'utf8'))
    expect(unsupportedKeywords(schema)).toEqual([])
  })

  it('validates scorers/<slug>.md and scorers/<slug>/scorer.md and catches semantic errors', () => {
    const dir = temp()
    writeFileSync(join(dir, 'plan-grounding.md'), validScorer())
    mkdirSync(join(dir, 'verifier-depth'))
    writeFileSync(
      join(dir, 'verifier-depth', 'scorer.md'),
      `---
name: verifier-depth
roles: [verifier]
passingScore: 0.8
labels:
  - value: thorough
    score: 1
  - value: shallow
    score: 0.2
---
Check that each acceptance scenario ran against the real boundary.
`,
    )
    expect(scorerProblems(ROOT, dir)).toEqual([])

    writeFileSync(join(dir, 'duplicate.md'), validScorer())
    expect(scorerProblems(ROOT, dir)).toEqual([
      'plan-grounding.md: duplicate scorer name "plan-grounding" (already in duplicate.md)',
    ])
  })

  it('rejects empty rubric, stages+roles violations, unknown stages/roles, bad labels, bad bounds, and unknown keys', () => {
    const dir = temp()
    const check = (name: string, content: string): string[] => {
      const file = join(dir, name)
      writeFileSync(file, content)
      return scorerProblems(ROOT, file)
    }

    expect(
      check(
        'both.md',
        `---
name: both
stages: [plan]
roles: [planner]
passingScore: 0.5
labels:
  - value: pass
    score: 1
  - value: fail
    score: 0
---
Check rubric.
`,
      ),
    ).toEqual([expect.stringMatching(/declare stages or roles, not both/)])

    expect(
      check(
        'neither.md',
        `---
name: neither
passingScore: 0.5
labels:
  - value: pass
    score: 1
  - value: fail
    score: 0
---
`,
      ),
    ).toEqual([expect.stringMatching(/rubric body is empty/), expect.stringMatching(/declare either stages or roles/)])

    expect(
      check(
        'unknown-targets.md',
        `---
name: unknown-targets
stages: [no-such-stage]
passingScore: 0.5
labels:
  - value: pass
    score: 1
  - value: pass
    score: 1
---
Rubric text.
`,
      ),
    ).toEqual([
      expect.stringMatching(/unknown stage "no-such-stage"/),
      expect.stringMatching(/duplicate label "pass"/),
      expect.stringMatching(/no label has score < passingScore/),
    ])

    expect(
      check(
        'unknown-role.md',
        `---
name: unknown-role
roles: [no-such-role]
passingScore: 0.9
labels:
  - value: low
    score: 0.2
  - value: mid
    score: 0.5
---
Rubric text.
`,
      ),
    ).toEqual([
      expect.stringMatching(/unknown role "no-such-role"/),
      expect.stringMatching(/no label has score >= passingScore/),
    ])

    expect(
      check(
        'bounds.md',
        `---
name: bounds
stages: [plan]
passingScore: 1.5
samplingRate: 120
extraKey: nope
labels:
  - value: a
    score: -0.1
  - value: b
    score: 1
---
Rubric text.
`,
      ),
    ).toEqual([
      expect.stringMatching(/\$\.labels\[0\]\.score: expected at least 0/),
      expect.stringMatching(/\$\.passingScore: expected at most 1/),
      expect.stringMatching(/\$\.samplingRate: expected at most 100/),
      expect.stringMatching(/\$\.extraKey: unknown key/),
    ])
  })

  it('samples deterministically by seed and respects boundary rates', () => {
    expect(shouldSample(0, 'run-1')).toBe(false)
    expect(shouldSample(100, 'run-1')).toBe(true)
    expect(() => shouldSample(-1, 'run-1')).toThrow(RangeError)
    expect(() => shouldSample(101, 'run-1')).toThrow(RangeError)

    const first = shouldSample(35, 'ticket-42')
    expect(shouldSample(35, 'ticket-42')).toBe(first)

    let hits = 0
    for (let index = 0; index < 1000; index++) {
      if (shouldSample(30, `run-${index}`)) hits++
    }
    expect(hits).toBeGreaterThan(240)
    expect(hits).toBeLessThan(360)
  })

  it('produces a structured learning-triage note on failing scores and omits note on passing scores', () => {
    const dir = temp()
    const file = join(dir, 'plan-grounding.md')
    writeFileSync(file, validScorer())
    const scorer = loadScorer(ROOT, file)

    expect(toLearningNote({ scorer, label: 'grounded', evidence: 'all cited' })).toEqual({
      pass: true,
      score: 1,
      note: undefined,
    })

    const failed = toLearningNote({
      scorer,
      label: 'ungrounded',
      evidence: 'Decision 2 cited src/missing.ts which does not exist.',
      run: 'run-99',
      stage: 'plan',
      role: 'planner',
    })
    expect(failed.pass).toBe(false)
    expect(failed.score).toBe(0)
    expect(failed.note).toContain('# Scorer failure: plan-grounding')
    expect(failed.note).toContain('Label: ungrounded (score 0 < passingScore 0.7)')
    expect(failed.note).toContain('Run: run-99')
    expect(failed.note).toContain('Stage: plan')
    expect(failed.note).toContain('Role: planner')
    expect(failed.note).toContain('Decision 2 cited src/missing.ts which does not exist.')
    expect(failed.note).toContain('Evaluate whether every decision in the plan cites a file and line verified in the repository.')

    expect(() => toLearningNote({ scorer, label: 'invented', evidence: 'x' })).toThrow(/unknown label "invented"/)
  })

  it('runs jig score check, sample, and note through bin/jig.mjs', () => {
    const dir = temp()
    const file = join(dir, 'plan-grounding.md')
    writeFileSync(file, validScorer())

    const checked = runJig(['score', 'check', dir])
    expect(checked.status).toBe(0)
    expect(checked.stdout).toMatch(/^score: .* ok\n$/)

    const sampledYes = runJig(['score', 'sample', '100', '--seed', 'abc'])
    expect(sampledYes.status).toBe(0)
    expect(sampledYes.stdout).toBe('sample\n')

    const sampledNo = runJig(['score', 'sample', '0', '--seed', 'abc'])
    expect(sampledNo.status).toBe(1)
    expect(sampledNo.stdout).toBe('skip\n')

    const noteMd = runJig([
      'score',
      'note',
      file,
      '--label',
      'partial',
      '--evidence',
      'Decision 3 had no file link',
      '--run',
      'r-7',
      '--stage',
      'plan',
      '--role',
      'planner',
    ])
    expect(noteMd.status).toBe(0)
    expect(noteMd.stdout).toContain('# Scorer failure: plan-grounding')
    expect(noteMd.stdout).toContain('Decision 3 had no file link')

    const noteJson = runJig(['score', 'note', file, '--label', 'grounded', '--evidence', 'ok', '--json'])
    expect(noteJson.status).toBe(0)
    expect(JSON.parse(noteJson.stdout)).toEqual({ pass: true, score: 1 })
  })
})
