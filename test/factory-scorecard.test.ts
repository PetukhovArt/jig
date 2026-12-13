import { expect, it } from 'vitest'
import { summarizeFactoryMetrics } from '../evals/factory-scorecard.mjs'

it('separates evidence volume from quality, spend and reliability', () => {
  expect(summarizeFactoryMetrics([
    { id: 'one', accepted: false, firstReviewPassed: false, hidden: { passed: 1, measured: 3 }, costUsd: 2,
      questions: { passed: 1, measured: 1 }, missedEscalations: 1, recovered: false,
      stages: [{ id: 'verify', inputTokens: 10, cacheReadTokens: 200, outputTokens: 3 }] },
    { id: 'two', accepted: true, firstReviewPassed: true, hidden: { passed: 2, measured: 2 }, costUsd: 1, recovered: true,
      stages: [{ id: 'verify', inputTokens: 12, outputTokens: 4 }] },
  ])).toMatchObject({
    quality: { firstReview: { measured: 2, passed: 1, rate: .5 }, hidden: { measured: 5, passed: 3, rate: .6 } },
    escalation: { missed: { total: 1, measured: 1 } },
    cost: { perAcceptedMrUsd: 3, stages: { verify: { inputTokens: { total: 22, measured: 2 }, cacheReadTokens: { total: 200, measured: 1 } } } },
    reliability: { recoveries: { measured: 2, passed: 1 }, fallbacks: { measured: 0, rate: null } },
  })
})

it('does not silently treat an unmeasured spend or fallback as zero', () => {
  expect(summarizeFactoryMetrics([{ id: 'no-counter', accepted: true }])).toMatchObject({
    cost: { perAcceptedMrUsd: null, costUsd: { measured: 0, total: null } },
    reliability: { fallbacks: { measured: 0, rate: null } },
  })
  expect(() => summarizeFactoryMetrics([{ id: 'same' }, { id: 'same' }])).toThrow('duplicate')
})

it('does not count an unknown review result as a rejected MR', () => {
  expect(summarizeFactoryMetrics([{ id: 'one', accepted: true, costUsd: 2 }, { id: 'two', costUsd: 3 }])).toMatchObject({
    cost: { perAcceptedMrUsd: null, costUsd: { total: 5, measured: 2 } },
  })
})
