import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { FACTORY_REVIEWERS, loadConfig, type FactoryReviewer } from '../core/config'
import { gitToplevel } from '../core/git'
import { resolvePluginRoot } from '../core/paths'
import { isObject } from '../core/validator'
import { ReviewHandoff } from './handoff'
import { readBerthReviewRoute, reviewPublicKey } from './berth-selection'

const USAGE = 'usage: jig review-handoff [--berth [--project <name> | --coordinator <id>]] select | request <run> <base> --reviewer dot | list | claim <id> | status <id> | wait <id> [--seconds N] | complete <id> <claim-token> < signed-review.json'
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
    reviewer: { type: 'string' }, seconds: { type: 'string' }, berth: { type: 'boolean' }, project: { type: 'string' },
    coordinator: { type: 'string' },
  } })
  const [command, first, second, extra] = positionals
  if (command === undefined || extra !== undefined) throw new Error(USAGE)
  const root = gitToplevel(process.cwd())
  if (!root) throw new Error('not inside a git repository')
  if (values.project !== undefined && values.berth !== true) throw new Error('project requires --berth')
  if (values.berth && values.reviewer !== undefined) throw new Error('do not override the reviewer selected in Berth')
  const coordinator = values.coordinator
  if (coordinator !== undefined && (values.berth !== true || values.project !== undefined
    || !/^[A-Za-z0-9_-]{1,128}$/.test(coordinator) || !['list', 'claim', 'status', 'complete'].includes(command))) {
    throw new Error('coordinator requires --berth and a worker command: list, claim, status, complete')
  }
  const route = values.berth ? readBerthReviewRoute(root, values.project, coordinator) : undefined
  if (command === 'select' && first === undefined && values.seconds === undefined) {
    write(route ? { reviewer: route.executor === 'dot' ? 'dot' : 'jig', profile: route.profile, configured: route.executor === 'cli' || Boolean(route.publicKey) }
      : { reviewer: reviewerOf(root, values.reviewer) })
    return 0
  }
  if (route?.executor === 'cli') throw new Error('Berth has not assigned Pre-review to Dot')
  const encoded = route ? route.publicKey : process.env[KEY]
  if (!encoded) throw new Error(route ? 'waiting for the trusted Dot reviewer key in Berth' : `missing trusted reviewer public key (${KEY})`)
  const key = reviewPublicKey(encoded)
  const queue = new ReviewHandoff(root, resolvePluginRoot(), key)
  if (command === 'request' && first && second && values.seconds === undefined && (route?.executor === 'dot' || values.reviewer === 'dot')) {
    const berthRun = values.berth ? process.env['BERTH_AGENT_ID'] : undefined
    if (berthRun && first !== berthRun) throw new Error('review request must use the current Berth coordinator session ID')
    write(queue.request(first, second))
    return 0
  }
  if (values.reviewer !== undefined || (values.seconds !== undefined && command !== 'wait')) throw new Error(USAGE)
  if (command === 'list' && first === undefined) {
    write(queue.list(coordinator))
    return 0
  }
  if (command === 'complete' && first && second) {
    const body: unknown = JSON.parse(readFileSync(0, 'utf8'))
    if (!isObject(body) || typeof body['signature'] !== 'string') throw new Error('expected a signed review envelope')
    write(queue.complete(first, second, body['report'], body['signature'], coordinator))
    return 0
  }
  if (!first || second !== undefined) throw new Error(USAGE)
  if (command === 'claim') {
    write(queue.claim(first, coordinator))
    return 0
  }
  if (command === 'status') {
    write(queue.status(first, coordinator))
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
