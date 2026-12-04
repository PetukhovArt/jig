import { parseArgs } from 'node:util'
import { loadConfig, type ForgeName } from '../core/config'
import { git } from '../core/git'
import { toSlash } from '../core/paths'
import { EnvironmentError, spawnExec, type Exec } from '../review-cycle/exec'
import { createForge, detectForge, type Discussion, type Forge, type OwnRequest } from '../review-cycle/forge'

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

export const formatStatus = (statuses: readonly RequestStatus[]): string =>
  statuses.length === 0
    ? 'no open merge requests of yours\n'
    : statuses
        .map((status) => {
          const head = `!${status.iid} ${status.title}${status.draft ? ' (draft)' : ''} -> ${status.targetBranch}: next ${status.next}`
          const lines = status.blockers.map((blocker) => `  - ${BLOCKER_TEXT[blocker.kind](blocker)}`)
          const waiting = status.threadsForReviewer.length > 0 ? [`  - ${status.threadsForReviewer.length} answered thread(s) wait for the reviewer`] : []
          return [head, ...lines, ...waiting, `  ${status.webUrl}`].join('\n')
        })
        .join('\n') + '\n'

const forgeOf = (cwd: string, exec: Exec): Forge => {
  const remote = git(['remote', 'get-url', 'origin'], cwd)
  if (!remote.ok) throw new EnvironmentError(`no origin remote in ${toSlash(cwd)}`)
  const name: ForgeName = loadConfig(cwd).reviewCycle?.forge ?? detectForge(remote.stdout.trim())
  return createForge(name, exec, cwd)
}

export const mrStatus = (forge: Forge): RequestStatus[] => {
  const me = forge.me()
  return forge.ownRequests().map((request) => requestStatus(request, forge.discussions(request.iid), me))
}

const USAGE = 'usage: jig mr status [--json]'

export const runMr = (args: string[], exec: Exec = spawnExec): number => {
  const [sub, ...rest] = args
  if (sub !== 'status') {
    process.stderr.write(`jig: ${USAGE}\n`)
    return 2
  }
  const { values } = parseArgs({ args: rest, options: { json: { type: 'boolean' } }, strict: true })
  try {
    const statuses = mrStatus(forgeOf(process.cwd(), exec))
    process.stdout.write(values.json === true ? `${JSON.stringify(statuses, null, 2)}\n` : formatStatus(statuses))
    return 0
  } catch (error) {
    if (!(error instanceof EnvironmentError)) throw error
    process.stderr.write(`jig: ${error.message}\n`)
    return error.exitCode
  }
}
