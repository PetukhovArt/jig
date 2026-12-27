import { resolve } from 'node:path'
import { pathsInCommand, pathsInPatch } from '../context/touched'
import { NATIVE_RULES } from '../context/native'
import { toProjectPath } from '../core/paths'
import type { EditPair, EventBase, FileEdit, JigEvent, NativeRules, Outcome, SessionSource, StartContext } from '../hook/types'
import type { AgentAdapter } from './adapter'
import { AGENT_PROJECT_DIRS, JIG_PROJECT_DIR } from './project-dir'
import { absoluteOf, buildHookParser, forgeCall, isObject, readCurrent, text, type Json, type PathContext } from './shared'

const SHELL_CALL = 'shell'
const PATCH_START = '*** Begin Patch'
const PATCH_FILE = /^\*\*\* (Update|Add|Delete) File: (.+)$/

const GROK_RELOAD = 'load'

const SESSION_SOURCES: readonly SessionSource[] = ['startup', 'resume', 'clear', 'compact', 'fork']

const agentDetails = (input: Json) => {
  const parent = text(input, 'parent_agent_id')
  const model = text(input, 'agent_model')
  const effort = text(input, 'agent_effort')
  return parent || model || effort ? { details: { ...(parent && { parent }), ...(model && { model }), ...(effort && { effort }) } } : {}
}

const HOOK_EVENT_NAMES: Record<JigEvent['kind'], string> = {
  'session-start': 'SessionStart',
  compact: 'PostCompact',
  prompt: 'UserPromptSubmit',
  'pre-invocation': 'UserPromptSubmit',
  'pre-edit': 'PreToolUse',
  'pre-patch': 'PreToolUse',
  'post-edit': 'PostToolUse',
  'post-patch': 'PostToolUse',
  touch: 'PostToolUse',
  'instructions-loaded': 'InstructionsLoaded',
  'pre-shell': 'PreToolUse',
  'pre-forge': 'PreToolUse',
  'pre-spawn': 'PreToolUse',
  'post-shell': 'PostToolUse',
  'subagent-start': 'SubagentStart',
  'subagent-stop': 'SubagentStop',
  stop: 'Stop',
}

const multiEditPairs = (input: Json): EditPair[] | undefined => {
  const edits = input['edits']
  if (!Array.isArray(edits)) return undefined
  const pairs: EditPair[] = []
  for (const edit of edits) {
    if (!isObject(edit)) return undefined
    const before = text(edit, 'old_string')
    const after = text(edit, 'new_string')
    if (before === undefined || after === undefined) return undefined
    pairs.push({ before, after })
  }
  return pairs
}

const rawFileOf = (toolName: string | undefined, input: Json): string | undefined =>
  toolName === 'NotebookEdit' ? text(input, 'notebook_path') : (text(input, 'file_path') ?? text(input, 'path') ?? text(input, 'notebook_path'))

const commandOf = (input: Json): string | undefined => {
  const command = input['command'] ?? input['cmd']
  if (typeof command === 'string') return command
  if (Array.isArray(command) && command.every((part) => typeof part === 'string')) return command.join(' ')
  return undefined
}

const patchOf = (input: Json): string | undefined =>
  [commandOf(input), text(input, 'input'), text(input, 'patch')].find((value) => value?.includes(PATCH_START) === true)

const patchEdits = (patch: string, paths: PathContext): FileEdit[] => {
  const files: FileEdit[] = []
  let current: { file: string; before: string[]; after: string[] } | undefined
  const flush = (): void => {
    if (current !== undefined) files.push({ file: current.file, edits: [{ before: current.before.join('\n'), after: current.after.join('\n') }] })
  }
  for (const line of patch.split(/\r?\n/)) {
    const header = PATCH_FILE.exec(line)
    if (header !== null) {
      flush()
      current = { file: toProjectPath(paths.projectRoot, absoluteOf((header[2] ?? '').trim(), paths)), before: [], after: [] }
    } else if (current !== undefined && line.startsWith('+') && !line.startsWith('+++')) {
      current.after.push(line.slice(1))
    } else if (current !== undefined && line.startsWith('-') && !line.startsWith('---')) {
      current.before.push(line.slice(1))
    }
  }
  flush()
  return files
}

const preEditEvent = (toolName: string | undefined, input: Json, paths: PathContext): JigEvent | undefined => {
  const patch = patchOf(input)
  if (patch !== undefined) return { kind: 'pre-patch', files: patchEdits(patch, paths) }
  const rawFile = rawFileOf(toolName, input)
  if (rawFile === undefined) return undefined
  const absolute = absoluteOf(rawFile, paths)
  const file = toProjectPath(paths.projectRoot, absolute)
  if (toolName === 'MultiEdit') {
    const edits = multiEditPairs(input)
    return edits === undefined ? undefined : { kind: 'pre-edit', file, edits }
  }
  if (toolName === 'NotebookEdit') {
    return { kind: 'pre-edit', file, edits: [{ before: '', after: text(input, 'new_source') ?? '' }] }
  }
  const content = text(input, 'content')
  if (content !== undefined) {
    return { kind: 'pre-edit', file, edits: [{ before: readCurrent(absolute), after: content }] }
  }
  const before = text(input, 'old_string')
  const after = text(input, 'new_string')
  if (before === undefined || after === undefined) return undefined
  return { kind: 'pre-edit', file, edits: [{ before, after }] }
}

const postEditEvent = (toolName: string | undefined, input: Json, paths: PathContext): JigEvent | undefined => {
  const patch = patchOf(input)
  if (patch !== undefined) return { kind: 'post-patch', files: pathsInPatch(patch, paths.cwd).map((path) => toProjectPath(paths.projectRoot, path)) }
  const rawFile = rawFileOf(toolName, input)
  return rawFile === undefined ? undefined : { kind: 'post-edit', file: toProjectPath(paths.projectRoot, rawFile, paths.cwd) }
}

const touchEvent = (toolName: string | undefined, input: Json, paths: PathContext): JigEvent | undefined => {
  const raw = rawFileOf(toolName, input)
  if (raw === undefined) return undefined
  return { kind: 'touch', paths: [absoluteOf(raw, paths)], read: toolName === 'Read' }
}

const sessionStartEvent = (input: Json): JigEvent => {
  const given = input['source'] === GROK_RELOAD ? 'resume' : input['source']
  const source = SESSION_SOURCES.find((candidate) => candidate === given) ?? 'startup'
  return { kind: 'session-start', source }
}

const toEvent = (name: string, input: Json, paths: PathContext): JigEvent | undefined => {
  const toolName = text(input, 'tool_name')
  const toolInput = isObject(input['tool_input']) ? input['tool_input'] : {}
  switch (name) {
    case 'session-start':
      return sessionStartEvent(input)
    case 'compact':
      return { kind: 'compact' }
    case 'user-prompt-submit': {
      const prompt = text(input, 'prompt')
      return prompt === undefined ? { kind: 'prompt' } : { kind: 'prompt', text: prompt }
    }
    case 'pre-edit':
      return preEditEvent(toolName, toolInput, paths)
    case 'post-edit':
      return postEditEvent(toolName, toolInput, paths)
    case 'touch':
      return touchEvent(toolName, toolInput, paths)
    case 'instructions-loaded': {
      const file = text(input, 'file_path')
      return file === undefined ? undefined : { kind: 'instructions-loaded', file: absoluteOf(file, paths) }
    }
    case 'pre-shell': {
      const interactive = input['permission_mode'] === 'default'
      const forge = forgeCall(toolName, toolInput, interactive)
      if (forge) return forge
      const command = commandOf(toolInput)
      const event: JigEvent = { kind: 'pre-shell', callId: text(input, 'tool_use_id') ?? SHELL_CALL }
      if (command === undefined) return event
      const cwd = text(toolInput, 'workdir') ?? text(toolInput, 'cwd')
      return { ...event, command, ...(cwd ? { cwd: absoluteOf(cwd, paths) } : {}), ...(interactive ? { interactive } : {}) }
    }
    case 'pre-spawn':
      return { kind: 'pre-spawn', agentType: text(toolInput, 'subagent_type') ?? '', prompt: text(toolInput, 'prompt') ?? '' }
    case 'post-shell': {
      const touched = pathsInCommand(commandOf(toolInput) ?? '', paths.cwd)
      const event: JigEvent = { kind: 'post-shell', callId: text(input, 'tool_use_id') ?? SHELL_CALL, isBackground: toolInput['run_in_background'] === true }
      return touched.length === 0 ? event : { ...event, paths: touched }
    }
    case 'subagent-start': {
      const agentId = text(input, 'agent_id')
      if (agentId === undefined) return undefined
      const prompt = text(input, 'prompt')
      const event: JigEvent = { kind: 'subagent-start', agentId, agentType: text(input, 'agent_type') ?? '', ...agentDetails(input) }
      return prompt === undefined ? event : { ...event, prompt }
    }
    case 'subagent-stop': {
      const transcriptPath = text(input, 'agent_transcript_path')
      const event: JigEvent = {
        kind: 'subagent-stop',
        ...agentDetails(input),
        agentId: text(input, 'agent_id') ?? '',
        agentType: text(input, 'agent_type') ?? '',
        message: text(input, 'last_assistant_message') ?? '',
        stopHookActive: input['stop_hook_active'] === true,
      }
      return transcriptPath === undefined ? event : { ...event, transcriptPath }
    }
    case 'stop': {
      const message = text(input, 'last_assistant_message')
      const event: JigEvent = { kind: 'stop', stopHookActive: input['stop_hook_active'] === true }
      return message === undefined ? event : { ...event, message }
    }
    default:
      return undefined
  }
}

const extraBaseOf = (input: Json): Pick<EventBase, 'agentId' | 'agentType'> => {
  const agentId = text(input, 'agent_id')
  const agentType = text(input, 'agent_type')
  return {
    ...(agentId === undefined ? {} : { agentId }),
    ...(agentType === undefined || agentType === '' ? {} : { agentType }),
  }
}

const parserFor = (projectDirEnvs: readonly string[]): AgentAdapter['parseHookInput'] =>
  buildHookParser({
    projectDirEnvs,
    sessionId: (input) => text(input, 'session_id') ?? text(input, 'sessionId'),
    cwd: (input) => resolve(text(input, 'cwd') ?? process.cwd()),
    toEvent,
    extraBase: extraBaseOf,
  })

export const parseHookInput = parserFor([JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude])

const permission = (hookEventName: string, decision: 'deny' | 'ask', reason: string): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName, permissionDecision: decision, permissionDecisionReason: reason } })

export const formatOutcome = (kind: JigEvent['kind'], outcome: Outcome): string => {
  const hookEventName = HOOK_EVENT_NAMES[kind]
  switch (outcome.type) {
    case 'none':
      return ''
    case 'deny':
      return permission(hookEventName, 'deny', outcome.reason)
    case 'ask':
      return permission(hookEventName, 'ask', outcome.reason)
    case 'context':
      return JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: outcome.text } })
    case 'block':
      return JSON.stringify({ decision: 'block', reason: outcome.reason })
  }
}

const askAsDeny = (kind: JigEvent['kind'], outcome: Outcome): string => formatOutcome(kind, outcome.type === 'ask' ? { type: 'deny', reason: outcome.reason } : outcome)

const compatible = (name: string, native: NativeRules, projectDirEnvs: readonly string[], startContext: StartContext, format = askAsDeny): AgentAdapter => ({
  name,
  attributesShell: true,
  startContext,
  native,
  parseHookInput: parserFor(projectDirEnvs),
  formatOutcome: format,
})

export const claude: AgentAdapter = compatible('claude', NATIVE_RULES.claude, [JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude], { session: true, subagent: true }, formatOutcome)
export const codex: AgentAdapter = compatible('codex', NATIVE_RULES.codex, [JIG_PROJECT_DIR], { session: true, subagent: true })
export const opencode: AgentAdapter = compatible('opencode', NATIVE_RULES.opencode, [JIG_PROJECT_DIR], { session: true, subagent: false })
export const grok: AgentAdapter = compatible('grok', NATIVE_RULES.grok, [JIG_PROJECT_DIR, AGENT_PROJECT_DIRS.claude], { session: false, subagent: false })
