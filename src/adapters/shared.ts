import { readFileSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { resolveProjectRoot } from '../core/paths'
import { ROLE_ENV, roleOf } from '../hook/agent-report'
import type { EventBase, JigEvent } from '../hook/types'
import type { AgentAdapter } from './adapter'
import { rememberSessionRoot, sessionRoot } from './session-root'

export type Json = Record<string, unknown>

export interface PathContext {
  projectRoot: string
  cwd: string
}

export interface HookParserSpec {
  projectDirEnvs: readonly string[]
  sessionId: (input: Json) => string | undefined
  cwd: (input: Json) => string
  toEvent: (name: string, input: Json, paths: PathContext) => JigEvent | undefined
  extraBase?: (input: Json) => Pick<EventBase, 'agentId' | 'agentType'>
}

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

export const text = (object: Json, key: string): string | undefined => {
  const value = object[key]
  return typeof value === 'string' ? value : undefined
}

export const forgeCall = (name: string | undefined, args: Json, interactive = false): JigEvent | undefined => {
  if (!/(^|_)create_(pull|merge)_request$/.test(name ?? '')) return undefined
  return { kind: 'pre-forge', source: text(args, 'head') ?? text(args, 'source_branch'), interactive }
}

export const readCurrent = (absolutePath: string): string => {
  try {
    return readFileSync(absolutePath, 'utf8')
  } catch {
    return ''
  }
}

export const absoluteOf = (raw: string, paths: PathContext): string => (isAbsolute(raw) ? raw : resolve(paths.cwd, raw))

export const parseJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch {
    return undefined
  }
}

export const buildHookParser =
  (spec: HookParserSpec): AgentAdapter['parseHookInput'] =>
  (name, raw, env = process.env) => {
    const input = parseJson(raw)
    if (!isObject(input)) return undefined
    const sessionId = spec.sessionId(input)
    if (sessionId === undefined || sessionId === '') return undefined
    const cwd = spec.cwd(input)
    const fromEnv = spec.projectDirEnvs.some((key) => env[key] !== undefined && env[key] !== '')
    const remembered = fromEnv || name === 'session-start' ? undefined : sessionRoot(sessionId)
    const projectRoot = remembered ?? resolveProjectRoot(cwd, env, spec.projectDirEnvs)
    if (!fromEnv && name === 'session-start') rememberSessionRoot(sessionId, projectRoot)
    const event = spec.toEvent(name, input, { projectRoot, cwd })
    if (event === undefined) return undefined
    const role = env[ROLE_ENV]?.trim()
    const base: EventBase = {
      sessionId,
      projectRoot,
      cwd,
      ...(spec.extraBase?.(input) ?? {}),
      ...(role === undefined || role === '' ? {} : { role: roleOf(role) }),
    }
    return { event, base }
  }
