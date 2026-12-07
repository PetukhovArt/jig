import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { TeamProcess } from '../src/core/config'
import type { Exec } from '../src/review-cycle/exec'
import { createForge } from '../src/review-cycle/forge'
import { teamAdapter } from '../src/review-cycle/team-adapter'

const JIRA = 'https://tracker.example'
const roots: string[] = []

const world = (statuses: string[], issueStatus: string, labels: string[] = []) => {
  const calls: string[] = []
  const gitlab: Record<string, unknown> = {
    user: { id: 1 },
    'projects/:fullpath/merge_requests?state=opened&author_id=1&per_page=100': [
      { iid: 7, title: 'PROJ-5 keep notes', source_branch: 'PROJ-5-notes', web_url: 'https://forge/7', labels },
      { iid: 8, title: 'chore: no key', source_branch: 'chore', web_url: 'https://forge/8', labels: [] },
    ],
    'projects/:fullpath/merge_requests/7/approvals': { approved_by: [] },
    'projects/:fullpath/merge_requests/7/discussions?per_page=100': [],
    'projects/:fullpath/merge_requests/8/discussions?per_page=100': [],
    'users?username=alice': [{ id: 42 }],
  }
  const jira: Record<string, unknown> = {
    'GET status': statuses.map((name) => ({ name })),
    'GET issue/PROJ-5?fields=summary,status,description,comment,subtasks': { fields: { status: { name: issueStatus } } },
    'GET issue/PROJ-5/transitions': { transitions: [{ id: '31', to: { name: 'Code Review' } }] },
    'POST issue/PROJ-5/transitions': '',
  }
  const exec: Exec = (command, args) => {
    if (command === 'curl') {
      const method = args[args.indexOf('-X') + 1] ?? 'GET'
      const path = (args.at(-1) ?? '').replace(`${JIRA}/rest/api/2/`, '')
      const data = args.includes('--data-binary') ? ` ${args[args.indexOf('--data-binary') + 1]}` : ''
      calls.push(`jira ${method} ${path}${data}`)
      const body = jira[`${method} ${path}`]
      return body === undefined ? { code: 22, stdout: '', stderr: 'curl: (22) 404' } : { code: 0, stdout: typeof body === 'string' ? body : JSON.stringify(body), stderr: '' }
    }
    const isPut = args.includes('PUT')
    const path = isPut ? (args[3] ?? '') : (args[1] ?? '')
    if (isPut) {
      calls.push(`gitlab PUT ${path} ${readFileSync(args[args.indexOf('--input') + 1] ?? '', 'utf8')}`)
      return { code: 0, stdout: '{}', stderr: '' }
    }
    const body = gitlab[path]
    return body === undefined ? { code: 1, stdout: '', stderr: `404 ${path}` } : { code: 0, stdout: JSON.stringify(body), stderr: '' }
  }
  const mainRoot = mkdtempSync(join(tmpdir(), 'jig-team-'))
  roots.push(mainRoot)
  const adapter = (team: TeamProcess) => teamAdapter(team, createForge('gitlab', exec, mainRoot), exec, mainRoot, { JIRA_TOKEN: 'secret' })
  return { calls, adapter, mainRoot }
}

const jiraTeam: TeamProcess = {
  jira: { url: JIRA, auth: 'bearer', tokenEnv: 'JIRA_TOKEN', key: '[A-Z][A-Z0-9]+-\\d+', statuses: { review: 'Code Review', returned: ['Reopened'] } },
  reviewers: ['alice'],
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('the built-in team process: Jira statuses and GitLab review', () => {
  it('lists a merge request whose issue the team returned, and notes one that names no issue', () => {
    const { adapter, mainRoot } = world(['Code Review', 'Reopened'], 'Reopened')
    const queue = adapter(jiraTeam).authorQueue()
    expect(queue?.rows).toEqual([{ refs: 'PROJ-5', repoDir: mainRoot, iid: 7, sourceBranch: 'PROJ-5-notes', draft: false, approved: false, webUrl: 'https://forge/7' }])
    expect(queue?.notes[0]?.text).toContain('!8 names no issue key')
  })

  it('hands back by moving the issue to the review status and setting the reviewers the config names', () => {
    const { adapter, calls } = world(['Code Review', 'Reopened'], 'Reopened')
    expect(adapter(jiraTeam).handback('PROJ-5')).toEqual(['PROJ-5 -> Code Review', '!7: reviewers alice'])
    expect(calls).toContain('jira POST issue/PROJ-5/transitions {"transition":{"id":"31"}}')
    expect(calls).toContain('gitlab PUT projects/:fullpath/merge_requests/7 {"reviewer_ids":[42]}')
  })

  it('fails at start and names a configured status the tracker does not have', () => {
    const { adapter } = world(['Code Review'], 'Reopened')
    expect(() => adapter(jiraTeam).authorQueue()).toThrow('Jira has no status "Reopened": fix reviewCycle.process.jira.statuses')
  })

  it('works from merge request labels in a project with no tracker', () => {
    const { adapter, calls } = world([], '', ['changes-requested'])
    const team: TeamProcess = { labels: { review: 'review', returned: 'changes-requested' }, reviewers: ['alice'] }
    expect(adapter(team).authorQueue()?.rows.map((row) => row.refs)).toEqual(['!7'])
    expect(adapter(team).handback('!7')).toEqual(['!7: label review', '!7: reviewers alice'])
    expect(calls).toContain('gitlab PUT projects/:fullpath/merge_requests/7 {"add_labels":"review","remove_labels":"changes-requested"}')
  })
})
