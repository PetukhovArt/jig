import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))

import { execFileSync } from 'node:child_process'
import { parseBerthReviewRoute, readBerthReviewRoute } from '../src/review/berth-selection'

const route = { stage: 'pre_review', profile: 'full' }

afterEach(() => vi.resetAllMocks())

describe('Berth pre-review selection', () => {
  it('preserves the configured CLI path and rejects an old CLI without the route subcommand', () => {
    expect(parseBerthReviewRoute({ ...route, executor: 'cli' })).toEqual({ executor: 'cli', profile: 'full' })
    vi.mocked(execFileSync).mockImplementation(() => {
      throw Object.assign(new Error('unsupported'), { status: 2, stderr: "error: unrecognized subcommand 'factory-review-route'" })
    })
    expect(() => readBerthReviewRoute('.')).toThrow('unsupported')
    expect(() => readBerthReviewRoute('.', undefined, 'coordinator')).toThrow('unsupported')
  })

  it('reads the exact coordinator and accepts a generic external reviewer', () => {
    const selection = { executor: 'external', reviewerId: 'independent-ci', reviewerName: 'Independent CI', publicKey: 'trusted' }
    vi.mocked(execFileSync).mockReturnValue(JSON.stringify({ ...route, ...selection }))
    expect(readBerthReviewRoute('.', undefined, 'active-run')).toEqual({ profile: 'full', ...selection })
    expect(execFileSync).toHaveBeenCalledWith('berth', ['factory-review-route', '--coordinator', 'active-run'], expect.any(Object))
    expect(parseBerthReviewRoute({ ...route, executor: 'external', reviewerId: null, reviewerName: null, publicKey: null }))
      .toEqual({ executor: 'external', profile: 'full' })
    expect(() => parseBerthReviewRoute({ ...route, ...selection, reviewerId: null })).toThrow('invalid external reviewer')
  })

  it('normalizes the legacy Berth route without branching in the handoff', () => {
    expect(parseBerthReviewRoute({ ...route, executor: 'dot', publicKey: 'trusted' }))
      .toEqual({ executor: 'external', profile: 'full', reviewerId: 'dot', publicKey: 'trusted' })
  })
})
