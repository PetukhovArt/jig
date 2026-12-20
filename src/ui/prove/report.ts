import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Validator } from '../../core/validator'
import { UsageError } from '../command'
import { readAcceptance } from './acceptance'

export type Language = 'ru' | 'en'

export function readReport(dir: string, lang: Language) {
  const file = join(dir, 'report.json')
  const validator = new Validator()
  let raw: unknown = {}
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      throw new UsageError(`${file}: invalid JSON`)
    }
  }
  const input = validator.object(raw, '$', ['screens', 'labels', 'review', 'mockup', 'decisions', 'acceptance']) ?? {}
  const acceptance = readAcceptance(input.acceptance === undefined ? {} : input.acceptance, validator)
  const screens = new Map<string, string>()
  const labels = new Map<string, string>()
  for (const [id, value] of Object.entries(validator.object(input.screens ?? {}, 'screens', undefined) ?? {})) {
    const screen = validator.string(value, `screens.${id}`)
    if (screen) screens.set(id, screen)
  }
  for (const [id, value] of Object.entries(validator.object(input.labels ?? {}, 'labels', undefined) ?? {})) {
    const pair = validator.object(value, `labels.${id}`, ['en', 'ru'])
    for (const [key, text] of Object.entries(pair ?? {})) {
      const label = validator.string(text, `labels.${id}.${key}`)
      if (label && key === lang) labels.set(id, label)
    }
  }
  const summary = (key: string) => input[key] === undefined ? undefined : validator.string(input[key], key)
  const review = summary('review')
  const mockup = summary('mockup')
  const decisions = summary('decisions')
  if (validator.errors.length) throw new UsageError(`${file}: ${validator.errors.join('; ')}`)
  return { lang, screens, labels, review, mockup, decisions, acceptance }
}

export type Report = ReturnType<typeof readReport>
