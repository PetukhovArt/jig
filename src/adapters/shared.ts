import { readFileSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

export type Json = Record<string, unknown>

export interface PathContext {
  projectRoot: string
  cwd: string
}

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

export const text = (object: Json, key: string): string | undefined => {
  const value = object[key]
  return typeof value === 'string' ? value : undefined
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
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}
