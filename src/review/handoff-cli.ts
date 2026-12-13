import { createPublicKey } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { FACTORY_REVIEWERS, loadConfig, type FactoryReviewer } from '../core/config'
import { gitToplevel } from '../core/git'
import { resolvePluginRoot } from '../core/paths'
import { isObject } from '../core/validator'
import { ReviewHandoff } from './handoff'

const USAGE = 'usage: jig review-handoff select [--reviewer jig|dot] | request <run> <base> --reviewer dot | list | claim <id> | status <id> | wait <id> [--seconds N] | complete <id> <claim-token> < signed-review.json'
const KEY = 'JIG_DOT_REVIEW_PUBLIC_KEY'
const write = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`)

const reviewerOf = (root: string, override?: string): FactoryReviewer => {
  if (override !== undefined) {
    for (const candidate of FACTORY_REVIEWERS) if (candidate === override) return candidate
    throw new Error('reviewer must be jig or dot')
  }
  const config = loadConfig(root)
  if (config.error) throw new Error(config.error)
  return config.factory?.reviewer ?? 'jig'
}

export const runReviewHandoff = async (args: string[]): Promise<number> => {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    reviewer: { type: 'string' }, seconds: { type: 'string' },
  } })
  const [command, first, second, extra] = positionals
  if (command === undefined || extra !== undefined) throw new Error(USAGE)
  const root = gitToplevel(process.cwd())
  if (!root) throw new Error('not inside a git repository')
  if (command === 'select' && first === undefined && values.seconds === undefined) {
    write({ reviewer: reviewerOf(root, values.reviewer) })
    return 0
  }
  const encoded = process.env[KEY]
  if (!encoded) throw new Error(`missing trusted reviewer public key (${KEY})`)
  const key = createPublicKey({ key: Buffer.from(encoded, 'base64'), format: 'der', type: 'spki' })
  const queue = new ReviewHandoff(root, resolvePluginRoot(), key)
  if (command === 'request' && first && second && values.seconds === undefined && values.reviewer === 'dot') {
    write(queue.request(first, second))
    return 0
  }
  if (values.reviewer !== undefined || (values.seconds !== undefined && command !== 'wait')) throw new Error(USAGE)
  if (command === 'list' && first === undefined) {
    write(queue.list())
    return 0
  }
  if (command === 'complete' && first && second) {
    const body: unknown = JSON.parse(readFileSync(0, 'utf8'))
    if (!isObject(body) || typeof body['signature'] !== 'string') throw new Error('expected a signed review envelope')
    write(queue.complete(first, second, body['report'], body['signature']))
    return 0
  }
  if (!first || second !== undefined) throw new Error(USAGE)
  if (command === 'claim') {
    write(queue.claim(first))
    return 0
  }
  if (command === 'status') {
    write(queue.status(first))
    return 0
  }
  if (command === 'wait') {
    const seconds = Number(values.seconds ?? '60')
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 110) throw new Error('seconds must be 1..110')
    const deadline = Date.now() + seconds * 1000
    let state = queue.status(first)
    while ((state.state === 'pending' || state.state === 'running') && Date.now() < deadline) {
      await sleep(1000)
      state = queue.status(first)
    }
    write(state)
    return state.state === 'completed' ? 0 : 1
  }
  throw new Error(USAGE)
}
