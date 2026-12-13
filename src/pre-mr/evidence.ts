import type { JournalRecord } from '../core/journal'

export type ItemResult = 'passed' | 'failed' | 'not checked'

export interface VerdictItem {
  item: string
  check: string
  result: ItemResult
  detail: string
}

const ITEM = /^([^:]+?):\s*(.*?)\s*->\s*(.*)$/s
const NOT_CHECKED = /^not[ -]checked\b[:\s-]*/i
const FAILED = /^fail(ed|s)?\b[:\s-]*/i

const resultOf = (raw: string): { result: ItemResult; detail: string } => {
  const notChecked = NOT_CHECKED.exec(raw)
  if (notChecked !== null) return { result: 'not checked', detail: raw.slice(notChecked[0].length) }
  const failed = FAILED.exec(raw)
  if (failed !== null) return { result: 'failed', detail: raw.slice(failed[0].length) }
  return { result: 'passed', detail: raw }
}

const evidenceParts = (evidence: string): string[] =>
  evidence.split(/;\s+(?=[^;:\s][^;:]*:\s)/).map((part) => part.trim()).filter((part) => part !== '')

export const verdictItems = (evidence: string): VerdictItem[] =>
  evidenceParts(evidence)
    .map((part) => {
      const match = ITEM.exec(part)
      if (match === null) return { item: '', check: part, result: 'passed', detail: 'recorded' }
      const [, item = '', check = '', raw = ''] = match
      return { item: item.trim(), check, ...resultOf(raw.trim()) }
    })

const HIDDEN_ITEM = /^HID-\d+$/

export interface Evidence {
  source: 'verifier' | 'ui' | 'break-it'
  item?: string
  set?: 'visible' | 'hidden'
  check: string
  result: string
  at: string
}

export const verifierEvidence = (verdict: JournalRecord): Evidence[] =>
  verdictItems(verdict.message ?? '')
    .filter((entry) => entry.result !== 'not checked')
    .map((entry) => ({
      source: 'verifier',
      ...(entry.item === '' ? {} : { item: entry.item, set: HIDDEN_ITEM.test(entry.item) ? 'hidden' : 'visible' }),
      check: entry.check,
      result: entry.result === 'failed' ? `failed${entry.detail === '' ? '' : `: ${entry.detail}`}` : entry.detail === '' ? 'passed' : entry.detail,
      at: verdict.ts,
    }))

export const verifierNotChecked = (verdict: JournalRecord): string[] =>
  verdictItems(verdict.message ?? '')
    .filter((entry) => entry.result === 'not checked')
    .map((entry) => `${entry.item}: ${entry.detail === '' ? 'no reason given' : entry.detail}`)

export const factoryVerdictEvidence = (evidence: string): string => {
  const hidden = /\bHID-\d+\b|jig:hidden-scenarios/i
  const publicItems: string[] = []
  const counts = { passed: 0, failed: 0, 'not checked': 0 }
  if (!hidden.test(evidence)) return evidence
  for (const part of evidenceParts(evidence)) {
    if (hidden.test(part)) {
      counts[verdictItems(part)[0]?.result ?? 'not checked']++
    } else if (ITEM.test(part)) {
      publicItems.push(part)
    }
  }
  if (Object.values(counts).some((count) => count > 0)) {
    publicItems.push('Hidden checks (' + Object.entries(counts).map(([result, count]) => count + ' ' + result).join(', ') + ')')
  }
  return publicItems.join('; ')
}
