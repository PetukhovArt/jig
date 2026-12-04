import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { parseJsonc } from '../core/jsonc'
import { toSlash } from '../core/paths'
import type { EditPair } from './types'

const JIG_CONFIG = /(^|\/)\.jig\/config(\.local)?\.jsonc$/
const OFF_VALUES: readonly unknown[] = [false, 'off']

export const isJigConfig = (file: string): boolean => JIG_CONFIG.test(toSlash(file))

const applyEdits = (current: string, edits: readonly EditPair[]): string =>
  edits.reduce((text, edit) => (edit.before === '' || edit.before === text ? edit.after : text.replace(edit.before, edit.after)), current)

const parse = (text: string): unknown => {
  try {
    return parseJsonc(text)
  } catch {
    return undefined
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const weakenedPaths = (before: unknown, after: unknown, path: string): string[] => {
  if (isRecord(before)) {
    if (after === undefined) return [`${path} removed`]
    if (!isRecord(after)) return OFF_VALUES.includes(after) ? [`${path} turned ${String(after)}`] : []
    return Object.keys(before).flatMap((key) => weakenedPaths(before[key], after[key], path === '' ? key : `${path}.${key}`))
  }
  if (OFF_VALUES.includes(before)) return []
  if (OFF_VALUES.includes(after)) return [`${path} turned ${String(after)}`]
  return after === undefined && before !== undefined && path.split('.').length === 1 ? [`${path} removed`] : []
}

export const configWeakening = (projectRoot: string, file: string, edits: readonly EditPair[]): string[] => {
  if (!isJigConfig(file)) return []
  const absolute = isAbsolute(file) ? file : join(projectRoot, file)
  const current = existsSync(absolute) ? readFileSync(absolute, 'utf8') : ''
  const before = parse(current) ?? {}
  const after = parse(applyEdits(current, edits))
  return after === undefined ? [] : weakenedPaths(before, after, '')
}

export const weakeningQuestion = (file: string, changes: readonly string[]): string =>
  `jig/config-guard: this edit of ${toSlash(file)} weakens jig's checks (${changes.join(', ')}). Only the user turns a check off: ask them, with the reason, before this edit runs.`
