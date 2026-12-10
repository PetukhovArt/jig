import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { NATIVE_RULES } from '../context/native'
import { pathsInCommand } from '../context/touched'
import { resolveProjectRoot, toProjectPath } from '../core/paths'
import { ROLE_ENV, roleOf } from '../hook/agent-report'
import type { EditPair, EventBase, JigEvent, Outcome } from '../hook/types'
import type { AgentAdapter, ParsedHook } from './adapter'
import { JIG_PROJECT_DIR } from './project-dir'
import { rememberSessionRoot, sessionRoot } from './session-root'
import { absoluteOf, isObject, parseJson, readCurrent, text, type Json, type PathContext } from './shared'

const SHELL_CALL = 'shell'
const FULL_TRANSCRIPT = 'transcript_full.jsonl'

const numberOf = (object: Json, key: string): number | undefined => {
  const value = object[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

const fileArgOf = (args: Json): string | undefined => text(args, 'Path') ?? text(args, 'path') ?? text(args, 'TargetFile')

const editPairsOf = (args: Json): EditPair[] | undefined => {
  const edits = args['Edits']
  if (Array.isArray(edits)) {
    const pairs: EditPair[] = []
    for (const edit of edits) {
      if (!isObject(edit)) return undefined
      const before = text(edit, 'Target')
      const after = text(edit, 'Replacement')
      if (before === undefined || after === undefined) return undefined
      pairs.push({ before, after })
    }
    return pairs.length === 0 ? undefined : pairs
  }
  const before = text(args, 'Target')
  const after = text(args, 'Replacement')
  if (before === undefined || after === undefined) return undefined
  return [{ before, after }]
}

const preEditEvent = (toolName: string | undefined, args: Json, paths: PathContext): JigEvent | undefined => {
  const rawFile = fileArgOf(args)
  if (rawFile === undefined) return undefined
  const absolute = absoluteOf(rawFile, paths)
  const file = toProjectPath(paths.projectRoot, absolute)
  if (toolName === 'write_file') {
    const content = text(args, 'Content')
    if (content === undefined) return undefined
    return { kind: 'pre-edit', file, edits: [{ before: readCurrent(absolute), after: content }] }
  }
  const edits = editPairsOf(args)
  return edits === undefined ? undefined : { kind: 'pre-edit', file, edits }
}

const postEditEvent = (args: Json, paths: PathContext): JigEvent | undefined => {
  const rawFile = fileArgOf(args)
  return rawFile === undefined ? undefined : { kind: 'post-edit', file: toProjectPath(paths.projectRoot, rawFile, paths.cwd) }
}

const touchEvent = (toolName: string | undefined, args: Json, paths: PathContext): JigEvent | undefined => {
  const rawFile = fileArgOf(args)
  if (rawFile === undefined) return undefined
  return { kind: 'touch', paths: [absoluteOf(rawFile, paths)], read: toolName === 'read_file' || toolName === 'view_file' }
}

export const lastAssistantMessageIn = (transcriptPath: string | undefined): string | undefined => {
  if (transcriptPath === undefined || transcriptPath === '') return undefined
  const fullPath = join(dirname(transcriptPath), FULL_TRANSCRIPT)
  const file = existsSync(fullPath) ? fullPath : transcriptPath
  let raw: string
  try {
    raw = readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  const lines = raw.split(/\r?\n/)
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (line === undefined || !line.includes('PLANNER_RESPONSE')) continue
    try {
      const entry = JSON.parse(line) as { type?: unknown; content?: unknown }
      if (entry.type === 'PLANNER_RESPONSE' && typeof entry.content === 'string' && entry.content.trim() !== '') {
        return entry.content
      }
    } catch {
      continue
    }
  }
  return undefined
}

const toEvent = (name: string, input: Json, paths: PathContext): JigEvent | undefined => {
  const toolCall = isObject(input['toolCall']) ? input['toolCall'] : {}
  const toolName = text(toolCall, 'name')
  const toolId = text(toolCall, 'id')
  const args = isObject(toolCall['args']) ? toolCall['args'] : {}
  switch (name) {
    case 'session-start':
      return { kind: 'session-start', source: 'startup' }
    case 'pre-invocation':
    case 'user-prompt-submit': {
      const invocationNum = numberOf(input, 'invocationNum') ?? 0
      const prompt = text(input, 'lastUserInput')
      return prompt === undefined ? { kind: 'pre-invocation', invocationNum } : { kind: 'pre-invocation', invocationNum, text: prompt }
    }
    case 'pre-edit':
      return preEditEvent(toolName, args, paths)
    case 'post-edit':
      return postEditEvent(args, paths)
    case 'touch':
      return touchEvent(toolName, args, paths)
    case 'pre-shell': {
      const command = text(args, 'CommandLine')
      const event: JigEvent = { kind: 'pre-shell', callId: toolId ?? SHELL_CALL }
      return command === undefined ? event : { ...event, command }
    }
    case 'post-shell': {
      const command = text(args, 'CommandLine') ?? ''
      const touched = pathsInCommand(command, paths.cwd)
      const event: JigEvent = { kind: 'post-shell', callId: toolId ?? SHELL_CALL, isBackground: args['IsDaemon'] === true }
      return touched.length === 0 ? event : { ...event, paths: touched }
    }
    case 'pre-spawn':
      return { kind: 'pre-spawn', agentType: text(args, 'TypeName') ?? '', prompt: text(args, 'Prompt') ?? '' }
    case 'stop': {
      const message = lastAssistantMessageIn(text(input, 'transcriptPath'))
      const event: JigEvent = { kind: 'stop', stopHookActive: input['continuationActive'] === true }
      return message === undefined ? event : { ...event, message }
    }
    default:
      return undefined
  }
}

const cwdOf = (input: Json): string => {
  const direct = text(input, 'cwd')
  if (direct !== undefined && direct !== '') return resolve(direct)
  const workspaces = input['workspacePaths']
  if (Array.isArray(workspaces) && typeof workspaces[0] === 'string' && workspaces[0] !== '') return resolve(workspaces[0])
  return resolve(process.cwd())
}

export const parseAgyHookInput = (name: string, raw: string, env: NodeJS.ProcessEnv = process.env): ParsedHook | undefined => {
  const input = parseJson(raw)
  if (!isObject(input)) return undefined
  const sessionId = text(input, 'conversationId') ?? text(input, 'sessionId')
  if (sessionId === undefined || sessionId === '') return undefined
  const cwd = cwdOf(input)
  const fromEnv = env[JIG_PROJECT_DIR] !== undefined && env[JIG_PROJECT_DIR] !== ''
  const remembered = fromEnv || name === 'session-start' ? undefined : sessionRoot(sessionId)
  const projectRoot = remembered ?? resolveProjectRoot(cwd, env, [JIG_PROJECT_DIR])
  if (!fromEnv && name === 'session-start') rememberSessionRoot(sessionId, projectRoot)
  const event = toEvent(name, input, { projectRoot, cwd })
  if (event === undefined) return undefined
  const role = env[ROLE_ENV]?.trim()
  const base: EventBase = {
    sessionId,
    projectRoot,
    cwd,
    ...(role === undefined || role === '' ? {} : { role: roleOf(role) }),
  }
  return { event, base }
}

const injectSystemMessage = (message: string): string =>
  JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: message } }] })

export const formatAgyOutcome = (kind: JigEvent['kind'], outcome: Outcome): string => {
  if (outcome.type === 'none') return ''
  switch (kind) {
    case 'pre-edit':
    case 'pre-patch':
    case 'pre-shell':
    case 'pre-spawn':
      if (outcome.type === 'deny' || outcome.type === 'ask') {
        return JSON.stringify({ decision: outcome.type, reason: outcome.reason })
      }
      return ''
    case 'session-start':
    case 'pre-invocation':
    case 'prompt':
      if (outcome.type === 'context') return injectSystemMessage(outcome.text)
      if (outcome.type === 'block') {
        return JSON.stringify({
          injectSteps: [{ errorMessage: { userMessage: outcome.reason } }],
          terminationBehavior: 'terminate',
        })
      }
      return ''
    case 'stop':
      if (outcome.type === 'block') {
        return JSON.stringify({ decision: 'continue', reason: outcome.reason })
      }
      return ''
    default:
      return ''
  }
}

export const agy: AgentAdapter = {
  name: 'agy',
  attributesShell: true,
  buffersPostToolContext: true,
  native: NATIVE_RULES.agy,
  parseHookInput: parseAgyHookInput,
  formatOutcome: formatAgyOutcome,
}
