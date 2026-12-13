import { execFileSync } from 'node:child_process'
import { createPublicKey, type KeyObject } from 'node:crypto'
import { isObject } from '../core/validator'

export type BerthReviewRoute = { executor: 'cli' | 'dot'; profile: 'full' | 'lite'; publicKey?: string }

export const parseBerthReviewRoute = (value: unknown): BerthReviewRoute => {
  if (!isObject(value) || value.stage !== 'pre_review' || (value.executor !== 'cli' && value.executor !== 'dot')
    || (value.profile !== 'full' && value.profile !== 'lite')) throw new Error('invalid factory review route from Berth')
  const { executor, profile, publicKey } = value
  if (executor === 'dot' && publicKey !== null && typeof publicKey !== 'string') throw new Error('invalid Dot key from Berth')
  return { executor, profile, ...(typeof publicKey === 'string' ? { publicKey } : {}) }
}

export const readBerthReviewRoute = (root: string, project?: string, coordinator?: string): BerthReviewRoute => {
  const args = ['factory-review-route', ...(project ? ['--project', project] : []),
    ...(coordinator ? ['--coordinator', coordinator] : [])]
  try {
    const json = execFileSync('berth', args, { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 5000 })
    return parseBerthReviewRoute(JSON.parse(json))
  } catch (error) {
    const failed = error as { status?: number; stderr?: string }
    if (failed.status === 2 && /unrecognized subcommand ['"]factory-review-route['"]/.test(failed.stderr ?? '')) {
      return { executor: 'cli', profile: 'full' }
    }
    throw error
  }
}

export const reviewPublicKey = (encoded: string): KeyObject =>
  createPublicKey({ key: Buffer.from(encoded, 'base64'), format: 'der', type: 'spki' })
