import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { FACTORY_REVIEWERS, loadConfig, type FactoryReviewer } from '../core/config'
import { gitToplevel } from '../core/git'
import { resolvePluginRoot } from '../core/paths'
import { isObject } from '../core/validator'
import { ReviewHandoff } from './handoff'
import { bindLiteWorktree, liteWorktreeCoordinator } from './factory-worktree'
import { pinnedBerthReviewRoute, readBerthReviewRoute, reviewPublicKey } from './berth-selection'

const USAGE = 'usage: jig review-handoff [--berth [--project <name> | --coordinator <id>]] select | bind --berth | request <run> <base> | list | claim <id> | status <id> | wait <id> [--base <original-target>] [--seconds N] | complete <id> <claim-token> < signed-review.json (standalone: --reviewer-id <id>, and --reviewer external for request)'
const KEY = 'JIG_EXTERNAL_REVIEW_PUBLIC_KEY'
const write = (value: unknown) => process.stdout.write(`${JSON.stringify(value)}\n`)

const reviewerOf = (root: string, override?: string): FactoryReviewer => {
  if (override !== undefined) {
    for (const candidate of FACTORY_REVIEWERS) if (candidate === override) return candidate
    throw new Error('reviewer must be jig or external')
  }
  const config = loadConfig(root)
  if (config.error) throw new Error(config.error)
  return config.factory?.reviewer ?? 'jig'
}

export const runReviewHandoff = async (args: string[]): Promise<number> => {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    reviewer: { type: 'string' }, 'reviewer-id': { type: 'string' }, seconds: { type: 'string' }, berth: { type: 'boolean' }, project: { type: 'string' },
    coordinator: { type: 'string' }, base: { type: 'string' },
  } })
  const [command, first, second, extra] = positionals
  if (command === undefined || extra !== undefined) throw new Error(USAGE)
  if (values.base !== undefined && command !== 'wait') throw new Error('--base is only supported by wait')
  if (values.berth && command === 'wait' && !values.base) throw new Error('Berth review wait requires --base <original-target>')
  const root = gitToplevel(process.cwd())
  if (!root) throw new Error('not inside a git repository')
  if (values.project !== undefined && values.berth !== true) throw new Error('project requires --berth')
  if (values.berth && (values.reviewer !== undefined || values['reviewer-id'] !== undefined)) throw new Error('do not override the reviewer selected in Berth')
  const coordinator = values.coordinator
  const workerCommand = ['list', 'claim', 'status', 'complete'].includes(command)
  if (values.berth && workerCommand && coordinator === undefined) throw new Error('Berth worker commands require --coordinator')
  if (coordinator !== undefined && (values.berth !== true || values.project !== undefined
    || !/^[A-Za-z0-9_-]{1,128}$/.test(coordinator) || !workerCommand)) {
    throw new Error('coordinator requires --berth and a worker command: list, claim, status, complete')
  }
  const activeRun = process.env['BERTH_AGENT_ID']
  const activeCommand = command === 'bind' || command === 'request' || command === 'wait'
  if (values.berth && activeCommand && (!activeRun || values.project !== undefined)) {
    throw new Error('bind, request and wait require the current pinned Berth coordinator')
  }
  const pin = coordinator ?? (activeCommand ? activeRun : undefined)
  const route = !values.berth ? undefined
    : pin ? pinnedBerthReviewRoute(root, pin) : readBerthReviewRoute(root, values.project)
  if (command === 'select' && first === undefined && values.seconds === undefined && values['reviewer-id'] === undefined) {
    write(route ? { reviewer: route.executor === 'external' ? 'external' : 'jig', profile: route.profile, reviewerId: route.reviewerId, reviewerName: route.reviewerName, configured: route.executor === 'cli' || Boolean(route.publicKey && route.reviewerId) }
      : { reviewer: reviewerOf(root, values.reviewer) })
    return 0
  }
  if (command === 'bind') {
    if (!activeRun || route?.profile !== 'lite' || first !== undefined || values.seconds !== undefined) {
      throw new Error('bind requires --berth and a pinned Lite coordinator in the candidate worktree')
    }
    bindLiteWorktree(root, activeRun)
    write({ profile: route.profile, coordinator: activeRun })
    return 0
  }
  if (activeCommand && route?.profile === 'lite' && liteWorktreeCoordinator(root) !== activeRun) {
    throw new Error('bind the candidate worktree to this Lite coordinator first')
  }
  if (route?.executor === 'cli') throw new Error('Berth has not assigned Pre-review to an external reviewer')
  const encoded = route ? route.publicKey : process.env[KEY]
  const reviewerId = route ? route.reviewerId : values['reviewer-id']
  if (!encoded || !reviewerId) throw new Error(route ? 'waiting for a connected external reviewer in Berth' : `missing --reviewer-id or trusted reviewer public key (${KEY})`)
  const key = reviewPublicKey(encoded)
  const queue = new ReviewHandoff(root, resolvePluginRoot(), reviewerId, key)
  if (command === 'request' && first && second && values.seconds === undefined && (route?.executor === 'external' || values.reviewer === 'external')) {
    const berthRun = values.berth ? process.env['BERTH_AGENT_ID'] : undefined
    if (values.berth && (!berthRun || first !== berthRun)) throw new Error('review request must use the current Berth coordinator session ID')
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
    const run = route ? process.env['BERTH_AGENT_ID'] : undefined
    if (route && !run) throw new Error('review wait requires the current Berth coordinator session ID')
    const seconds = Number(values.seconds ?? '60')
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 110) throw new Error('seconds must be 1..110')
    const state = await queue.wait(first, seconds * 1000, run, values.base)
    write(state)
    return state.state === 'completed' && isObject(state.report) && state.report['status'] === 'done' ? 0 : 1
  }
  throw new Error(USAGE)
}
