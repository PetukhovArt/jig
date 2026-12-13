import { describe, expect, it } from 'vitest'
import { verificationProblems } from '../src/blueprint/verification'

const head = 'a'.repeat(40)
const plan = {
  validation: [
    { id: 'HP-1', surface: 'real-dev', profile: 'project/dev-journal' },
    { id: 'HP-2' },
  ],
}
const ready = {
  status: 'done', head,
  fixtures: [{ id: 'slot-2/run-19', profile: 'project/dev-journal', surface: 'real-dev', target: 'dev-journal-slot-2', ownership: 'reused' }],
}
const good = {
  status: 'done', head, verdict: 'PASS',
  items: [
    { item: 'HP-1', set: 'visible', result: 'passed', surface: 'real-dev', fixtureId: 'slot-2/run-19', target: 'dev-journal-slot-2' },
    { item: 'HP-2', set: 'visible', result: 'passed' },
  ],
}

describe('factory acceptance evidence', () => {
  it('accepts a required real DEV scenario only on the prepared fixture and exact reviewed SHA', () => {
    expect(verificationProblems(plan, ready, good, head)).toEqual([])
    expect(verificationProblems(plan, ready, good, 'b'.repeat(40))).toEqual(['environment is not ready for this SHA'])
    expect(verificationProblems(plan, ready, { ...good, head: 'b'.repeat(40) }, head)).toEqual(['verification did not pass on this SHA'])
  })

  it('does not turn a mock, a different project, or empty data into a real-dev pass', () => {
    const mock = { ...good, items: good.items.map((row) => row.item === 'HP-1' ? { ...row, surface: 'mock' } : row) }
    const anotherProfile = { ...ready, fixtures: ready.fixtures.map((fixture) => ({ ...fixture, profile: 'elsewhere' })) }
    expect(verificationProblems(plan, ready, mock, head)[0]).toContain('HP-1: no matching real-dev fixture')
    expect(verificationProblems(plan, anotherProfile, good, head)[0]).toContain('HP-1: no matching real-dev fixture')
    expect(verificationProblems(plan, { ...ready, status: 'blocked' }, good, head)).toEqual(['environment is not ready for this SHA'])
  })

  it('rejects gaps, duplicate claims, and an empty acceptance list', () => {
    const skipped = { ...good, verdict: 'PASS+NOTES' }
    expect(verificationProblems(plan, ready, skipped, head)).toEqual(['verification did not pass on this SHA'])
    expect(verificationProblems(plan, ready, { ...good, items: [...good.items, ...good.items] }, head)).toHaveLength(2)
    expect(verificationProblems({ validation: [] }, ready, good, head)).toEqual(['plan has no acceptance scenarios'])
  })
})

it('does not silently drop a hidden scenario supplied by the examiner', () => {
  const hidden = { status: 'done', scenarios: [{ id: 'HID-1' }] }
  expect(verificationProblems(plan, ready, good, head, hidden)).toEqual(['HID-1: requires exactly one passing hidden check'])
  expect(verificationProblems(plan, ready, {
    ...good, items: [...good.items, { item: 'HID-1', set: 'hidden', result: 'passed', surface: 'real-dev', fixtureId: 'slot-2/run-19', target: 'dev-journal-slot-2' }],
  }, head, hidden)).toEqual([])
})

it('requires actual distinct reviewer commands when independence is requested', async () => {
  const { independentReviewers } = await import('../src/ui/council/council')
  const claude = { name: 'one', command: 'claude {brief}', harness: 'Claude', model: 'A' }
  const codex = { name: 'two', command: 'codex {brief}', harness: 'Codex', model: 'B' }
  expect(independentReviewers([claude, codex])).toBe(true)
  expect(independentReviewers([claude, { ...codex, model: ' a ' }])).toBe(false)
  expect(independentReviewers([claude, { ...codex, command: claude.command }])).toBe(false)
  expect(independentReviewers([{ name: 'host-1' }, { name: 'host-2' }])).toBe(false)
})

it('does not allow a mocked or different target for the hidden acceptance check', () => {
  const hidden = { status: 'done', scenarios: [{ id: 'HID-1', surface: 'real-dev', profile: 'project/dev-journal' }] }
  expect(verificationProblems(plan, ready, {
    ...good, items: [...good.items, { item: 'HID-1', set: 'hidden', result: 'passed', surface: 'mock', fixtureId: 'slot-2/run-19', target: 'another-target' }],
  }, head, hidden)).toEqual(['HID-1: no matching live fixture for the hidden check'])
})
