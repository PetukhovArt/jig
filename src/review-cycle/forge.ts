import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ForgeName } from '../core/config'
import { EnvironmentError, firstLine, parseJsonPages, type Exec } from './exec'

export interface Note {
  id: string
  author: string
  system: boolean
  resolvable: boolean
  resolved: boolean
  createdAt: string
  body: string
}

export interface Discussion {
  id: string
  notes: Note[]
}

export interface ReviewRequest {
  iid: number
  sourceBranch: string
  draft: boolean
  webUrl: string
}

export type CiState = 'failing' | 'pending' | 'passing' | 'none'

export interface OwnRequest {
  iid: number
  title: string
  webUrl: string
  sourceBranch: string
  targetBranch: string
  draft: boolean
  conflict: boolean
  ci: CiState
}

export interface Head {
  sha: string
  target: string
}

/** What the review cycle reads from and deletes on the forge. Everything else goes through the forge CLI by the skill. */
export interface Forge {
  readonly name: ForgeName
  /** The current user: GitLab numeric id, GitHub login. */
  me(): string
  /** Open merge requests where the current user is a reviewer. */
  reviewQueue(): ReviewRequest[]
  /** Open merge requests the current user authored, with conflict and CI state. */
  ownRequests(): OwnRequest[]
  /** Anyone approved. */
  approved(iid: number): boolean
  /** The head commit and the target branch name. */
  head(iid: number): Head
  commitDates(iid: number): string[]
  discussions(iid: number): Discussion[]
  /** undefined: no such thread on the merge request. */
  discussion(iid: number, id: string): Discussion | undefined
  deleteNote(iid: number, noteId: string): void
  reply(iid: number, discussionId: string, body: string): void
  resolve(iid: number, discussionId: string): void
}

/** `github` when the remote is on a GitHub host, `gitlab` otherwise (self-hosted GitLab often has no "gitlab" in its host). */
export const detectForge = (remote: string): ForgeName => (/github/i.test(remote) ? 'github' : 'gitlab')

export type Json = Record<string, unknown>

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

export const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')

export class Cli {
  constructor(
    private readonly exec: Exec,
    private readonly bin: string,
    private readonly cwd: string,
  ) {}

  run(args: readonly string[], label: string): string {
    const result = this.exec(this.bin, args, this.cwd)
    if (result.code === 0) return result.stdout
    const reason = result.error ?? (firstLine(result.stderr) || firstLine(result.stdout) || `exit ${String(result.code)}`)
    throw new EnvironmentError(`${this.bin} ${label}: ${reason}`)
  }

  json(args: readonly string[], label: string): unknown[] {
    const output = this.run(args, label)
    try {
      return parseJsonPages(output)
    } catch {
      throw new EnvironmentError(`${this.bin} ${label}: unreadable JSON`)
    }
  }

  one(args: readonly string[], label: string): Json {
    const [value] = this.json(args, label)
    if (!isObject(value)) throw new EnvironmentError(`${this.bin} ${label}: expected an object`)
    return value
  }
}

export const objects = (values: unknown[]): Json[] => values.filter(isObject)

const gitlabNote = (raw: Json): Note => ({
  id: text(raw['id']),
  author: isObject(raw['author']) ? text(raw['author']['id']) : '',
  system: raw['system'] === true,
  resolvable: raw['resolvable'] === true,
  resolved: raw['resolved'] === true,
  createdAt: text(raw['created_at']),
  body: text(raw['body']),
})

export const gitlabDiscussion = (raw: Json): Discussion => ({
  id: text(raw['id']),
  notes: Array.isArray(raw['notes']) ? objects(raw['notes']).map(gitlabNote) : [],
})

const GITLAB_CI: Readonly<Record<string, CiState>> = {
  failed: 'failing',
  canceled: 'failing',
  success: 'passing',
  skipped: 'passing',
  manual: 'pending',
  created: 'pending',
  pending: 'pending',
  running: 'pending',
  preparing: 'pending',
  scheduled: 'pending',
  waiting_for_resource: 'pending',
}

const gitlabCi = (raw: Json): CiState => {
  const pipeline = raw['head_pipeline'] ?? raw['pipeline']
  return isObject(pipeline) ? (GITLAB_CI[text(pipeline['status'])] ?? 'pending') : 'none'
}

export const gitlabForge = (exec: Exec, cwd: string): Forge => {
  const cli = new Cli(exec, 'glab', cwd)
  const mr = (iid: number): string => `projects/:fullpath/merge_requests/${iid}`
  let me: string | undefined
  return {
    name: 'gitlab',
    me() {
      if (me !== undefined) return me
      const id = text(cli.one(['api', 'user'], 'api user')['id'])
      if (!/^\d+$/.test(id)) throw new EnvironmentError(`glab api user: no numeric user id (host, token or remote is wrong)`)
      me = id
      return me
    },
    reviewQueue() {
      const path = `projects/:fullpath/merge_requests?state=opened&reviewer_id=${this.me()}&per_page=100`
      return objects(cli.json(['api', path, '--paginate'], `api ${path}`)).map((raw) => ({
        iid: Number(raw['iid']),
        sourceBranch: text(raw['source_branch']),
        draft: raw['draft'] === true || raw['work_in_progress'] === true,
        webUrl: text(raw['web_url']),
      }))
    },
    ownRequests() {
      const path = `projects/:fullpath/merge_requests?state=opened&author_id=${this.me()}&per_page=100`
      return objects(cli.json(['api', path, '--paginate'], `api ${path}`)).map((listed) => {
        const iid = Number(listed['iid'])
        const raw = cli.one(['api', mr(iid)], `api ${mr(iid)}`)
        return {
          iid,
          title: text(raw['title']),
          webUrl: text(raw['web_url']),
          sourceBranch: text(raw['source_branch']),
          targetBranch: text(raw['target_branch']),
          draft: raw['draft'] === true || raw['work_in_progress'] === true,
          conflict: raw['has_conflicts'] === true,
          ci: gitlabCi(raw),
        }
      })
    },
    approved(iid) {
      const approvals = cli.one(['api', `${mr(iid)}/approvals`], `api ${mr(iid)}/approvals`)
      const by = approvals['approved_by']
      return Array.isArray(by) && by.length > 0
    },
    head(iid) {
      const raw = cli.one(['api', mr(iid)], `api ${mr(iid)}`)
      const sha = text(raw['sha'])
      if (sha === '') throw new EnvironmentError(`glab api ${mr(iid)}: no head sha`)
      return { sha, target: text(raw['target_branch']) }
    },
    commitDates(iid) {
      const path = `${mr(iid)}/commits?per_page=100`
      return objects(cli.json(['api', path, '--paginate'], `api ${path}`)).map((raw) => text(raw['created_at']))
    },
    discussions(iid) {
      const path = `${mr(iid)}/discussions?per_page=100`
      return objects(cli.json(['api', path, '--paginate'], `api ${path}`)).map(gitlabDiscussion)
    },
    discussion(iid, id) {
      const path = `${mr(iid)}/discussions/${id}`
      try {
        return gitlabDiscussion(cli.one(['api', path], `api ${path}`))
      } catch (error) {
        if (error instanceof EnvironmentError && /404/.test(error.message)) return undefined
        throw error
      }
    },
    deleteNote(iid, noteId) {
      const path = `${mr(iid)}/notes/${noteId}`
      cli.run(['api', '--method', 'DELETE', path], `api DELETE ${path}`)
    },
    reply(iid, discussionId, body) {
      const path = `${mr(iid)}/discussions/${discussionId}/notes`
      const dir = mkdtempSync(join(tmpdir(), 'jig-note-'))
      try {
        const payload = join(dir, 'payload.json')
        writeFileSync(payload, JSON.stringify({ body }))
        cli.run(['api', '--method', 'POST', path, '-H', 'Content-Type: application/json', '--input', payload], `api POST ${path}`)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    resolve(iid, discussionId) {
      const path = `${mr(iid)}/discussions/${discussionId}`
      cli.run(['api', '--method', 'PUT', path, '-f', 'resolved=true'], `api PUT ${path}`)
    },
  }
}

const THREADS_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) { pullRequest(number: $number) { reviewThreads(first: 100) { nodes {
    id isResolved comments(first: 100) { nodes { databaseId author { login } createdAt body } }
  } } } }
}`

const githubComment = (raw: Json, resolvable: boolean, resolved: boolean): Note => ({
  id: text(raw['databaseId'] ?? raw['id']),
  author: isObject(raw['author']) ? text(raw['author']['login']) : isObject(raw['user']) ? text(raw['user']['login']) : '',
  system: false,
  resolvable,
  resolved,
  createdAt: text(raw['createdAt'] ?? raw['created_at']),
  body: text(raw['body']),
})

const path = (value: unknown, keys: readonly string[]): unknown =>
  keys.reduce<unknown>((current, key) => (isObject(current) ? current[key] : undefined), value)

const nodes = (value: unknown): Json[] => {
  const list = path(value, ['nodes'])
  return Array.isArray(list) ? objects(list) : []
}

export const githubThreads = (response: Json): Discussion[] =>
  nodes(path(response, ['data', 'repository', 'pullRequest', 'reviewThreads'])).map((thread) => {
    const resolved = thread['isResolved'] === true
    return { id: text(thread['id']), notes: nodes(thread['comments']).map((comment) => githubComment(comment, true, resolved)) }
  })

const FAILING_CHECK = new Set(['FAILURE', 'ERROR', 'CANCELLED', 'TIMED_OUT', 'ACTION_REQUIRED', 'STARTUP_FAILURE'])

const githubCi = (rollup: unknown): CiState => {
  const checks = Array.isArray(rollup) ? objects(rollup) : []
  if (checks.length === 0) return 'none'
  const results = checks.map((check) => text(check['conclusion'] ?? check['state']).toUpperCase())
  if (results.some((result) => FAILING_CHECK.has(result))) return 'failing'
  return results.every((result) => ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(result)) ? 'passing' : 'pending'
}

/** GitHub through `gh`: reads only. Withdrawing a thread is not supported yet. */
export const githubForge = (exec: Exec, cwd: string): Forge => {
  const cli = new Cli(exec, 'gh', cwd)
  const view = (iid: number, fields: string): Json => cli.one(['pr', 'view', String(iid), '--json', fields], `pr view ${iid}`)
  const unsupported = (operation: string): never => {
    throw new EnvironmentError(`${operation} is not supported on GitHub yet`)
  }
  let me: string | undefined
  return {
    name: 'github',
    me() {
      me ??= text(cli.one(['api', 'user'], 'api user')['login'])
      if (me === '') throw new EnvironmentError('gh api user: no login (run gh auth login)')
      return me
    },
    reviewQueue() {
      const seen = new Map<number, ReviewRequest>()
      for (const search of ['review-requested:@me', 'reviewed-by:@me']) {
        const args = ['pr', 'list', '--state', 'open', '--search', search, '--limit', '200', '--json', 'number,headRefName,isDraft,url']
        for (const raw of objects(cli.json(args, `pr list --search ${search}`))) {
          const iid = Number(raw['number'])
          seen.set(iid, { iid, sourceBranch: text(raw['headRefName']), draft: raw['isDraft'] === true, webUrl: text(raw['url']) })
        }
      }
      return [...seen.values()]
    },
    ownRequests() {
      const args = ['pr', 'list', '--author', '@me', '--state', 'open', '--limit', '200', '--json', 'number,title,url,headRefName,baseRefName,isDraft,mergeable,statusCheckRollup']
      return objects(cli.json(args, 'pr list --author @me')).map((raw) => ({
        iid: Number(raw['number']),
        title: text(raw['title']),
        webUrl: text(raw['url']),
        sourceBranch: text(raw['headRefName']),
        targetBranch: text(raw['baseRefName']),
        draft: raw['isDraft'] === true,
        conflict: raw['mergeable'] === 'CONFLICTING',
        ci: githubCi(raw['statusCheckRollup']),
      }))
    },
    approved(iid) {
      const reviews = view(iid, 'latestReviews')['latestReviews']
      return Array.isArray(reviews) && objects(reviews).some((review) => review['state'] === 'APPROVED')
    },
    head(iid) {
      const raw = view(iid, 'headRefOid,baseRefName')
      const sha = text(raw['headRefOid'])
      if (sha === '') throw new EnvironmentError(`gh pr view ${iid}: no head sha`)
      return { sha, target: text(raw['baseRefName']) }
    },
    commitDates(iid) {
      const commits = view(iid, 'commits')['commits']
      return Array.isArray(commits) ? objects(commits).map((commit) => text(commit['committedDate'])) : []
    },
    discussions(iid) {
      const args = ['api', 'graphql', '-F', 'owner={owner}', '-F', 'repo={repo}', '-F', `number=${iid}`, '-f', `query=${THREADS_QUERY}`]
      const threads = githubThreads(cli.one(args, `api graphql reviewThreads ${iid}`))
      const issuePath = `repos/{owner}/{repo}/issues/${iid}/comments`
      const general = objects(cli.json(['api', issuePath, '--paginate'], `api ${issuePath}`)).map((raw) => ({
        id: text(raw['id']),
        notes: [githubComment(raw, false, false)],
      }))
      return [...threads, ...general]
    },
    discussion: () => unsupported('withdraw and merge'),
    deleteNote: () => unsupported('withdraw'),
    reply: () => unsupported('merge'),
    resolve: () => unsupported('merge'),
  }
}

export const createForge = (name: ForgeName, exec: Exec, cwd: string): Forge =>
  name === 'github' ? githubForge(exec, cwd) : gitlabForge(exec, cwd)
