import { resolvePluginRoot } from '../core/paths'
import { pinnedBerthReviewRoute, reviewPublicKey, type BerthReviewRoute } from './berth-selection'
import { ReviewHandoff } from './handoff'

type ExternalReviewProof =
  | { state: 'not-needed'; profile?: BerthReviewRoute['profile'] }
  | { state: 'clean'; id: string; profile: BerthReviewRoute['profile'] }
  | { state: 'blocked'; reason: string; profile?: never }

export const externalReviewProof = (root: string, head: string, request: string | undefined, berth: boolean, base?: string): ExternalReviewProof => {
  if (!berth && request === undefined) return { state: 'not-needed' }
  const run = process.env['BERTH_AGENT_ID']
  if (!run) return { state: 'blocked', reason: 'Factory review requires the pinned Berth coordinator session' }
  try {
    const route = pinnedBerthReviewRoute(root, run)
    if (route.executor === 'cli' && request === undefined) return { state: 'not-needed', profile: route.profile }
    if (route.executor !== 'external' || !route.reviewerId || !route.publicKey) return { state: 'blocked', reason: 'Berth has no connected external reviewer for this request' }
    if (!request) return { state: 'blocked', reason: 'External pre-review needs --external-review with a signed request id' }
    const state = new ReviewHandoff(root, resolvePluginRoot(), route.reviewerId, reviewPublicKey(route.publicKey)).status(request, run)
    if ((base !== undefined && state.base !== base) || state.head !== head) return { state: 'blocked', reason: 'External reviewer reviewed a different base or SHA' }
    if (state.state !== 'completed') return { state: 'blocked', reason: `External pre-review is ${state.state}` }
    const result = state.report as { status?: unknown; verdict?: unknown }
    if (result.status !== 'done' || result.verdict !== 'clean') return { state: 'blocked', reason: 'External reviewer did not return a clean pre-review' }
    return { state: 'clean', id: request, profile: route.profile }
  } catch (error) {
    return { state: 'blocked', reason: error instanceof Error ? error.message : String(error) }
  }
}
