import { parseArgs } from 'node:util'
import { loadConfig } from '../core/config'
import { appendJournal, readJournal } from '../core/journal'
import { toSlash } from '../core/paths'
import { MAIN_AGENT } from '../core/state'
import type { ProcessAdapter, QueueRow } from '../review-cycle/adapter'
import { BlockedRefError, EnvironmentError, spawnExec, type Exec } from '../review-cycle/exec'
import type { Discussion, OwnRequest } from '../review-cycle/forge'
import { adapterFor, repoContext, type Repo } from '../review-cycle/review-cycle'

export type Blocker =
  | { kind: 'conflict' }
  | { kind: 'threads'; ids: string[] }
  | { kind: 'ci-failing' }
  | { kind: 'ci-pending' }

export interface RequestStatus {
  iid: number
  title: string
  webUrl: string
  sourceBranch: string
  targetBranch: string
  draft: boolean
  ci: OwnRequest['ci']
  conflict: boolean
  threadsForYou: string[]
  threadsForReviewer: string[]
  blockers: Blocker[]
  next: 'you' | 'reviewer' | 'ci' | 'merge'
}

export interface AuthorStatus extends RequestStatus {
  refs: string
  returned: boolean | null
  rounds: number
  declineReplies: 'post' | 'draft'
}

const openThreads = (discussions: readonly Discussion[]): Discussion[] =>
  discussions.filter((discussion) => {
    const notes = discussion.notes.filter((note) => !note.system)
    return notes.length > 0 && notes.some((note) => note.resolvable) && !notes.some((note) => note.resolved)
  })

const lastAuthor = (discussion: Discussion): string => discussion.notes.filter((note) => !note.system).at(-1)?.author ?? ''

const requestStatus = (request: OwnRequest, discussions: readonly Discussion[], me: string): RequestStatus => {
  const open = openThreads(discussions)
  const threadsForYou = open.filter((thread) => lastAuthor(thread) !== me).map((thread) => thread.id)
  const threadsForReviewer = open.filter((thread) => lastAuthor(thread) === me).map((thread) => thread.id)
  const blockers: Blocker[] = [
    ...(request.conflict ? [{ kind: 'conflict' } as const] : []),
    ...(threadsForYou.length > 0 ? [{ kind: 'threads', ids: threadsForYou } as const] : []),
    ...(request.ci === 'failing' ? [{ kind: 'ci-failing' } as const] : []),
    ...(request.ci === 'pending' ? [{ kind: 'ci-pending' } as const] : []),
  ]
  const yours = blockers.some((blocker) => blocker.kind !== 'ci-pending')
  const next = yours ? 'you' : request.ci === 'pending' ? 'ci' : threadsForReviewer.length > 0 ? 'reviewer' : 'merge'
  const { iid, title, webUrl, sourceBranch, targetBranch, draft, ci, conflict } = request
  return { iid, title, webUrl, sourceBranch, targetBranch, draft, ci, conflict, threadsForYou, threadsForReviewer, blockers, next }
}

const BLOCKER_TEXT: Record<Blocker['kind'], (blocker: Blocker) => string> = {
  conflict: () => 'conflict with the target branch',
  threads: (blocker) => `${blocker.kind === 'threads' ? blocker.ids.length : 0} thread(s) wait for you`,
  'ci-failing': () => 'CI failed',
  'ci-pending': () => 'CI is running',
}

export const MAX_ROUNDS = 3

export const formatStatus = (statuses: readonly AuthorStatus[]): string =>
  statuses.length === 0
    ? 'no open merge requests of yours\n'
    : statuses
        .map((status) => {
          const head = `!${status.iid} ${status.title}${status.draft ? ' (draft)' : ''} -> ${status.targetBranch}: next ${status.next}`
          const returned = status.returned === true ? [`  - returned to you (${status.refs}), round ${status.rounds + 1} of ${MAX_ROUNDS}`] : []
          const lines = status.blockers.map((blocker) => `  - ${BLOCKER_TEXT[blocker.kind](blocker)}`)
          const waiting = status.threadsForReviewer.length > 0 ? [`  - ${status.threadsForReviewer.length} answered thread(s) wait for the reviewer`] : []
          return [head, ...returned, ...lines, ...waiting, `  ${status.webUrl}`].join('\n')
        })
        .join('\n') + '\n'

const roundsOf = (mainRoot: string, iid: number): number =>
  readJournal(mainRoot).filter((entry) => entry.kind === 'handback' && entry.rule === String(iid)).length

const sameDir = (a: string, b: string): boolean => toSlash(a).toLowerCase() === toSlash(b).toLowerCase()

const returnedRows = (adapter: ProcessAdapter, mainRoot: string): QueueRow[] | undefined =>
  adapter.authorQueue()?.rows.filter((row) => sameDir(row.repoDir, mainRoot))

export const mrStatus = (repo: Repo, adapter: ProcessAdapter): AuthorStatus[] => {
  const me = repo.forge.me()
  const returned = returnedRows(adapter, repo.mainRoot)
  const declineReplies = loadConfig(repo.mainRoot).reviewCycle?.declineReplies ?? 'post'
  return repo.forge.ownRequests().map((request) => {
    const row = returned?.find((candidate) => candidate.iid === request.iid)
    return {
      ...requestStatus(request, repo.forge.discussions(request.iid), me),
      refs: row?.refs ?? `!${request.iid}`,
      returned: returned === undefined ? null : row !== undefined,
      rounds: roundsOf(repo.mainRoot, request.iid),
      declineReplies,
    }
  })
}

export interface Handback {
  configured: boolean
  lines: string[]
  round: number
  maxRounds: number
}

export const handBack = (repo: Repo, adapter: ProcessAdapter, iid: number): Handback => {
  const refs = returnedRows(adapter, repo.mainRoot)?.find((row) => row.iid === iid)?.refs ?? `!${iid}`
  const results = refs.split(',').map((ref) => adapter.handback(ref.trim()))
  const isConfigured = results.every((lines) => lines !== undefined)
  const round = roundsOf(repo.mainRoot, iid) + 1
  const lines = isConfigured
    ? results.flatMap((result) => result ?? [])
    : [`handback is not configured: the process adapter (${adapter.label}) has no handback op, so the reviewers of !${iid} are not told; say so in the reply`]
  appendJournal(repo.mainRoot, { session: 'cli', agent: MAIN_AGENT, kind: 'handback', tool: 'jig', rule: String(iid), message: `round ${round}: ${lines.join('; ')}` })
  const next = round >= MAX_ROUNDS ? `if !${iid} comes back again, stop and ask the person instead of fixing` : `!${iid} may come back ${MAX_ROUNDS - round} more time(s)`
  return { configured: isConfigured, lines: [...lines, `round ${round} of ${MAX_ROUNDS}: ${next}`], round, maxRounds: MAX_ROUNDS }
}

const USAGE = 'usage: jig mr status [--json] | jig mr handback <iid> [--json]'

export const runMr = (args: string[], exec: Exec = spawnExec): number => {
  const [sub, ...rest] = args
  const { values, positionals } = parseArgs({ args: rest, options: { json: { type: 'boolean' } }, allowPositionals: true, strict: true })
  const iid = Number(positionals[0])
  const isUsage = sub === 'handback' ? positionals.length !== 1 || !(Number.isInteger(iid) && iid > 0) : sub !== 'status' || positionals.length > 0
  if (isUsage) {
    process.stderr.write(`jig: ${USAGE}\n`)
    return 2
  }
  try {
    const cwd = process.cwd()
    const repo = repoContext(cwd, exec)
    const adapter = adapterFor(repo, undefined, { cwd, exec })
    if (sub === 'handback') {
      const result = handBack(repo, adapter, iid)
      process.stdout.write(values.json === true ? `${JSON.stringify(result, null, 2)}\n` : `${result.lines.join('\n')}\n`)
      return 0
    }
    const statuses = mrStatus(repo, adapter)
    process.stdout.write(values.json === true ? `${JSON.stringify(statuses, null, 2)}\n` : formatStatus(statuses))
    return 0
  } catch (error) {
    if (!(error instanceof EnvironmentError) && !(error instanceof BlockedRefError)) throw error
    process.stderr.write(`jig: ${error.message}\n`)
    return error.exitCode
  }
}
