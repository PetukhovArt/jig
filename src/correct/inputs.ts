import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { git } from '../core/git'
import { ensureJigDir, resolveProjectRoot, toSlash } from '../core/paths'
import { claudeProjectsDir, projectSlug } from '../review/cost'
import { listWorktrees } from '../worktree/list'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_DAYS = 14
const MAX_MESSAGE = 600
const MAX_MESSAGES = 300
const REWORK = /^(Revert "|fixup!|squash!|amend!)|\b(revert|undo|roll ?back)\b/i
const USAGE = 'usage: jig correct inputs [--days <positive integer>]'

interface UserMessage {
  session: string
  ts: string
  text: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const textOf = (content: unknown): string | undefined => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content) || content.some((part) => isRecord(part) && part['type'] === 'tool_result')) return undefined
  const parts = content.filter((part) => isRecord(part) && part['type'] === 'text').map((part) => String((part as Record<string, unknown>)['text']))
  return parts.length === 0 ? undefined : parts.join('\n')
}

const cleaned = (text: string): string =>
  text
    .replace(/<pasted_content[\s\S]*?<\/pasted_content>/g, '[pasted text]')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .trim()

const followUp = (record: Record<string, unknown>): boolean => {
  const position = record['turnPosition']
  return !isRecord(position) || typeof position['promptIndex'] !== 'number' || position['promptIndex'] > 1
}

const userMessagesIn = (transcript: string, since: number): UserMessage[] =>
  transcript.split('\n').flatMap((line): UserMessage[] => {
    if (!line.includes('"type":"user"')) return []
    let record: unknown
    try {
      record = JSON.parse(line)
    } catch {
      return []
    }
    if (!isRecord(record) || record['type'] !== 'user' || record['isMeta'] === true || record['isSidechain'] === true) return []
    const origin = record['origin']
    if (isRecord(origin) && origin['kind'] !== 'human') return []
    const ts = String(record['timestamp'] ?? '')
    if (!(Date.parse(ts) >= since) || !followUp(record)) return []
    const raw = textOf(isRecord(record['message']) ? record['message']['content'] : undefined)
    if (raw === undefined || raw.trimStart().startsWith('<')) return []
    const text = cleaned(raw)
    if (text === '') return []
    return [{ session: String(record['sessionId'] ?? ''), ts, text: text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE)}…` : text }]
  })

const hostMessages = (projectRoot: string, since: number): { messages: UserMessage[]; note: string } => {
  const projectsDir = claudeProjectsDir()
  if (!existsSync(projectsDir)) return { messages: [], note: 'no Claude Code transcripts on this machine; another host keeps none jig can read' }
  let checkouts: string[]
  try {
    checkouts = listWorktrees(projectRoot).map((worktree) => worktree.path)
  } catch {
    checkouts = [projectRoot]
  }
  const files = checkouts
    .map((checkout) => join(projectsDir, projectSlug(checkout)))
    .filter((dir) => existsSync(dir))
    .flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith('.jsonl')).map((name) => join(dir, name)))
    .filter((file) => statSync(file).mtimeMs >= since)
  const messages = files
    .flatMap((file) => userMessagesIn(readFileSync(file, 'utf8'), since))
    .sort((left, right) => left.ts.localeCompare(right.ts))
    .filter((message, index, all) => all.findIndex((other) => other.session === message.session && other.text === message.text) === index)
    .slice(-MAX_MESSAGES)
  return { messages, note: `${files.length} Claude Code sessions of this repository and its worktrees` }
}

const reworkCommits = (projectRoot: string, days: number): string[] => {
  const log = git(['log', `--since=${days} days ago`, '--format=%h %ad %s', '--date=short', '--all'], projectRoot)
  return log.ok ? log.stdout.split('\n').filter((line) => REWORK.test(line.split(' ').slice(2).join(' '))) : []
}

export const runCorrect = (args: string[]): number => {
  const [step, ...rest] = args
  if (step !== 'inputs') throw new Error(USAGE)
  const { values } = parseArgs({ args: rest, options: { days: { type: 'string' } }, strict: true })
  const days = values.days === undefined ? DEFAULT_DAYS : Number(values.days)
  if (!Number.isInteger(days) || days <= 0) throw new Error(USAGE)
  const projectRoot = resolveProjectRoot(process.cwd())
  const since = Date.now() - days * DAY_MS
  const commits = reworkCommits(projectRoot, days)
  const host = hostMessages(projectRoot, since)
  const date = new Date().toISOString().slice(0, 10)
  const dir = join(ensureJigDir(projectRoot).runs, 'correct', date)
  mkdirSync(dir, { recursive: true })
  const path = join(dir, 'inputs.md')
  writeFileSync(
    path,
    [
      `# Correction inputs, last ${days} days`,
      '',
      '## Reverts and fixups',
      '',
      ...(commits.length > 0 ? commits.map((line) => `- ${line}`) : ['none']),
      '',
      `## The user's follow-up messages (${host.note})`,
      '',
      ...(host.messages.length > 0 ? host.messages.map((message) => `- ${message.ts.slice(0, 16)} ${message.session.slice(0, 8)}: ${message.text.replace(/\s*\n\s*/g, ' / ')}`) : ['none']),
      '',
    ].join('\n'),
  )
  process.stdout.write(`${toSlash(path)}\n${commits.length} rework commits, ${host.messages.length} user messages\n`)
  return 0
}
