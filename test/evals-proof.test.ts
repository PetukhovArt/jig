import { describe, expect, it } from 'vitest'
import { caseVerdict, effortVerdict, negativeVerdict, pickEffort } from '../evals/proof.mjs'

const runs = (scores: number[], cost = 1) => scores.map((score) => ({ score, costUsd: cost }))

describe('proof verdicts', () => {
  it.each([
    [[0.8, 0.9], [0.5, 0.7], 'gain'],
    [[0.6, 0.9], [0.5, 0.7], 'not-proven'],
    [[0.3, 0.4], [0.6, 0.7], 'loss'],
  ])('with %j against without %j is %s: a gain needs the worst run with the part above the best without it', (withScores, withoutScores, verdict) => {
    expect(caseVerdict(runs(withScores), runs(withoutScores)).verdict).toBe(verdict)
  })

  it('takes a case both branches pass as a gain only when the part makes it cheaper', () => {
    expect(caseVerdict(runs([1, 1], 0.5), runs([1, 1], 1)).verdict).toBe('gain')
    expect(caseVerdict(runs([1, 1], 1), runs([1, 1], 1)).verdict).toBe('ceiling')
  })

  it('fails a negative control that scores lower or costs over a fifth more', () => {
    expect(negativeVerdict(runs([1, 1]), runs([1, 1])).verdict).toBe('clean')
    expect(negativeVerdict(runs([0.8, 1]), runs([1, 1])).verdict).toBe('loss')
    expect(negativeVerdict(runs([1, 1], 1.3), runs([1, 1])).verdict).toBe('loss')
    expect(effortVerdict([{ verdict: 'gain' }, { verdict: 'ceiling' }], [{ verdict: 'clean' }])).toBe('not-proven')
  })

  it('picks the cheapest proven effort unless a higher one beats it in every run', () => {
    const level = (effort: string, scores: number[]) => ({ effort, verdict: 'proven' as const, cases: [{ with: { scores } }] })
    expect(pickEffort([level('high', [0.9, 0.9]), level('medium', [0.9, 0.8])])).toBe('medium')
    expect(pickEffort([level('high', [1, 1]), level('medium', [0.7, 0.8])])).toBe('high')
  })
})
