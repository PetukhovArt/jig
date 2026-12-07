import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { JiraProcess, TeamProcess } from '../core/config'
import { ensureJigDir } from '../core/paths'
import type { ProcessAdapter, Queue, QueueRow, Transition } from './adapter'
import { BlockedRefError, EnvironmentError, firstLine, type Exec } from './exec'
import { Cli, isObject, objects, text, type Forge, type Json } from './forge'

interface Listed {
  iid: number
  title: string
  sourceBranch: string
  draft: boolean
  webUrl: string
  labels: string[]
}

const listed = (raw: Json): Listed => ({
  iid: Number(raw['iid']),
  title: text(raw['title']),
  sourceBranch: text(raw['source_branch']),
  draft: raw['draft'] === true || raw['work_in_progress'] === true,
  webUrl: text(raw['web_url']),
  labels: Array.isArray(raw['labels']) ? raw['labels'].map(text) : [],
})

const withTempFile = <T>(content: string, use: (path: string) => T): T => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-process-'))
  try {
    const path = join(dir, 'body')
    writeFileSync(path, content)
    return use(path)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const jiraClient = (jira: JiraProcess, exec: Exec, cwd: string, env: NodeJS.ProcessEnv) => {
  const token = env[jira.tokenEnv]
  const user = jira.userEnv === undefined ? undefined : env[jira.userEnv]
  const authorization = (): string => {
    if (token === undefined || token === '') throw new EnvironmentError(`Jira token: ${jira.tokenEnv} is not set`)
    if (jira.auth === 'bearer') return `Bearer ${token}`
    if (user === undefined || user === '') throw new EnvironmentError(`Jira user: ${jira.userEnv ?? 'userEnv'} is not set`)
    return `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`
  }
  const call = (method: 'GET' | 'POST', path: string, body?: unknown): unknown => {
    const url = `${jira.url.replace(/\/+$/, '')}/rest/api/2/${path}`
    const headers = `Authorization: ${authorization()}\nAccept: application/json\nContent-Type: application/json\n`
    return withTempFile(headers, (headerFile) => {
      const args = ['-sS', '-f', '-X', method, '-H', `@${headerFile}`, ...(body === undefined ? [] : ['--data-binary', JSON.stringify(body)]), url]
      const result = exec('curl', args, cwd)
      if (result.code !== 0) throw new EnvironmentError(`Jira ${method} ${path}: ${result.error ?? (firstLine(result.stderr) || `curl exit ${String(result.code)}`)}`)
      if (result.stdout.trim() === '') return undefined
      try {
        return JSON.parse(result.stdout) as unknown
      } catch {
        throw new EnvironmentError(`Jira ${method} ${path}: unreadable JSON`)
      }
    })
  }
  const issue = (key: string): Json => {
    const raw = call('GET', `issue/${encodeURIComponent(key)}?fields=summary,status,description,comment,subtasks`)
    if (!isObject(raw)) throw new EnvironmentError(`Jira issue ${key}: expected an object`)
    return raw
  }
  const fields = (raw: Json): Json => (isObject(raw['fields']) ? raw['fields'] : {})
  return {
    statusNames: (): Set<string> => {
      const raw = call('GET', 'status')
      return new Set((Array.isArray(raw) ? objects(raw) : []).map((status) => text(status['name'])))
    },
    status: (key: string): string => {
      const status = fields(issue(key))['status']
      return isObject(status) ? text(status['name']) : ''
    },
    spec: (key: string): string => {
      const raw = fields(issue(key))
      const comments = isObject(raw['comment']) && Array.isArray(raw['comment']['comments']) ? objects(raw['comment']['comments']) : []
      const subtasks = Array.isArray(raw['subtasks']) ? objects(raw['subtasks']) : []
      return [
        `# ${key}: ${text(raw['summary'])}`,
        '',
        text(raw['description']),
        ...(subtasks.length === 0 ? [] : ['', '## Subtasks', ...subtasks.map((task) => `- ${text(task['key'])} ${isObject(task['fields']) ? text(task['fields']['summary']) : ''}`)]),
        ...(comments.length === 0 ? [] : ['', '## Comments', ...comments.map((comment) => `- ${text(comment['body'])}`)]),
      ].join('\n')
    },
    moveTo: (key: string, target: string): string => {
      const raw = call('GET', `issue/${encodeURIComponent(key)}/transitions`)
      const transitions = isObject(raw) && Array.isArray(raw['transitions']) ? objects(raw['transitions']) : []
      const transition = transitions.find((candidate) => isObject(candidate['to']) && text(candidate['to']['name']) === target)
      if (transition === undefined) throw new BlockedRefError(`${key}: no Jira transition to "${target}" from its current status`)
      call('POST', `issue/${encodeURIComponent(key)}/transitions`, { transition: { id: text(transition['id']) } })
      return `${key} -> ${target}`
    },
  }
}

export const teamAdapter = (team: TeamProcess, forge: Forge, exec: Exec, mainRoot: string, env: NodeJS.ProcessEnv = process.env): ProcessAdapter => {
  const glab = new Cli(exec, 'glab', mainRoot)
  const mr = (iid: number): string => `projects/:fullpath/merge_requests/${iid}`
  const list = (who: 'reviewer_id' | 'author_id'): Listed[] => {
    const path = `projects/:fullpath/merge_requests?state=opened&${who}=${forge.me()}&per_page=100`
    return objects(glab.json(['api', path, '--paginate'], `api ${path}`)).map(listed)
  }
  const jira = team.jira === undefined ? undefined : jiraClient(team.jira, exec, mainRoot, env)
  let checked = false
  const checkStatuses = (): void => {
    if (checked || jira === undefined || team.jira === undefined) return
    const known = jira.statusNames()
    const { review, returned, ready } = team.jira.statuses
    const missing = [review, ...returned, ...(ready === undefined ? [] : [ready])].filter((name) => !known.has(name))
    if (missing.length > 0) throw new EnvironmentError(`Jira has no status ${missing.map((name) => `"${name}"`).join(', ')}: fix reviewCycle.process.jira.statuses`)
    checked = true
  }
  const keysOf = (request: Listed): string[] => {
    if (team.jira === undefined) return []
    const pattern = new RegExp(team.jira.key, 'g')
    return [...new Set([...`${request.title} ${request.sourceBranch}`.matchAll(pattern)].map((match) => match[0]))]
  }
  const row = (request: Listed, refs: string): QueueRow => ({
    refs,
    repoDir: mainRoot,
    iid: request.iid,
    sourceBranch: request.sourceBranch,
    draft: request.draft,
    approved: forge.approved(request.iid),
    webUrl: request.webUrl,
  })
  const select = (requests: Listed[], isIn: (request: Listed, keys: string[]) => boolean): Queue => {
    const queue: Queue = { rows: [], notes: [] }
    for (const request of requests) {
      const keys = keysOf(request)
      if (jira !== undefined && keys.length === 0) {
        queue.notes.push({ refs: `!${request.iid}`, text: `!${request.iid} names no issue key (${team.jira?.key}) in its title or branch` })
        continue
      }
      if (isIn(request, keys)) queue.rows.push(row(request, jira === undefined ? `!${request.iid}` : keys.join(',')))
    }
    return queue
  }
  const hasStatus = (keys: string[], names: readonly string[]): boolean => jira !== undefined && keys.some((key) => names.includes(jira.status(key)))
  const waitsOnAuthor = (iid: number): boolean => {
    const me = forge.me()
    return forge.discussions(iid).some((discussion) => {
      const notes = discussion.notes.filter((note) => !note.system)
      return notes.some((note) => note.resolvable) && !notes.some((note) => note.resolved) && (notes.at(-1)?.author ?? me) !== me
    })
  }
  const requestsOf = (ref: string): number[] => {
    if (ref.startsWith('!')) return [Number(ref.slice(1))]
    return list('author_id').filter((request) => keysOf(request).includes(ref)).map((request) => request.iid)
  }
  const putJson = (iid: number, body: unknown): void =>
    withTempFile(JSON.stringify(body), (file) => {
      glab.run(['api', '--method', 'PUT', mr(iid), '-H', 'Content-Type: application/json', '--input', file], `api PUT ${mr(iid)}`)
    })
  const reviewerIds = (): number[] =>
    (team.reviewers ?? []).map((name) => {
      const [user] = objects(glab.json(['api', `users?username=${encodeURIComponent(name)}`], `api users?username=${name}`))
      const id = Number(user?.['id'])
      if (!Number.isInteger(id)) throw new EnvironmentError(`GitLab has no user ${name}: fix reviewCycle.process.reviewers`)
      return id
    })
  const relabel = (iid: number, add: string, remove: string): string => {
    putJson(iid, { add_labels: add, remove_labels: remove })
    return `!${iid}: label ${add}`
  }
  return {
    label: `built-in team process (${[jira === undefined ? undefined : 'Jira statuses', team.labels === undefined ? undefined : 'GitLab labels'].filter(Boolean).join(', ')})`,
    queue: () => {
      checkStatuses()
      return select(list('reviewer_id'), (request, keys) =>
        jira !== undefined ? hasStatus(keys, [team.jira?.statuses.review ?? '']) : request.labels.includes(team.labels?.review ?? ''),
      )
    },
    rules: () => new Map([['stale', 'off']]),
    spec: (refs) => {
      if (jira === undefined) return undefined
      const keys = refs.split(',').map((ref) => ref.trim()).filter((ref) => !ref.startsWith('!'))
      if (keys.length === 0) return undefined
      const dir = join(ensureJigDir(mainRoot).cache, 'specs')
      mkdirSync(dir, { recursive: true })
      const path = join(dir, `${keys.join('_')}.md`)
      writeFileSync(path, `${keys.map((key) => jira.spec(key)).join('\n\n')}\n`)
      return path
    },
    baseCheck: () => [],
    transition: (ref: string, target: Transition) => {
      if (target === 'none') return [`${ref}: nothing to record`]
      if (jira !== undefined && !ref.startsWith('!')) {
        checkStatuses()
        const status = target === 'returned' ? team.jira?.statuses.returned[0] : team.jira?.statuses.ready
        return status === undefined ? [`${ref}: no status for ${target}, nothing recorded`] : [jira.moveTo(ref, status)]
      }
      if (team.labels === undefined) return [`${ref}: no labels configured, nothing recorded`]
      const [review, returned] = [team.labels.review, team.labels.returned]
      return requestsOf(ref).map((iid) => (target === 'returned' ? relabel(iid, returned, review) : `!${iid}: ready, label unchanged`))
    },
    authorQueue: () => {
      checkStatuses()
      return select(list('author_id'), (request, keys) => {
        const returned = jira !== undefined ? hasStatus(keys, team.jira?.statuses.returned ?? []) : request.labels.includes(team.labels?.returned ?? '')
        return returned || waitsOnAuthor(request.iid)
      })
    },
    handback: (ref) => {
      const lines: string[] = []
      if (jira !== undefined && !ref.startsWith('!')) {
        checkStatuses()
        lines.push(jira.moveTo(ref, team.jira?.statuses.review ?? ''))
      }
      const ids = reviewerIds()
      for (const iid of requestsOf(ref)) {
        if (team.labels !== undefined && (jira === undefined || ref.startsWith('!'))) lines.push(relabel(iid, team.labels.review, team.labels.returned))
        if (ids.length > 0) {
          putJson(iid, { reviewer_ids: ids })
          lines.push(`!${iid}: reviewers ${(team.reviewers ?? []).join(', ')}`)
        }
      }
      return lines
    },
  }
}
