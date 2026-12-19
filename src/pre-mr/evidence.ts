import type { JournalRecord } from '../core/journal'
import { isObject } from '../core/validator'

type ItemResult = 'passed' | 'failed' | 'not checked'

interface VerdictItem {
  item: string
  set: 'visible' | 'hidden'
  check: string
  result: ItemResult
  detail: string
}

export interface Evidence {
  source: 'verifier' | 'ui' | 'break-it'
  item?: string
  set?: 'visible' | 'hidden'
  check: string
  result: string
  at: string
}

const HIDDEN = /\bHID-\d+\b|jig:hidden-scenarios/i

const legacyItems = (message: string): unknown[] =>
  message.split(/;\s*(?=[^;:\s][^;:]*:)/).map((part) => {
    const [left, right, extra] = part.split('->')
    if (!left || !right || extra !== undefined) return undefined
    const colon = left.indexOf(':')
    const outcome = /^(passed|failed|not checked)(?=$|[:,\s])/i.exec(right.trim())
    if (colon < 1 || !outcome) return undefined
    const result = outcome[0].toLowerCase()
    const detail = result === 'passed' ? right.trim() : right.trim().slice(result.length).replace(/^[:\s-]*/, '') || result
    return { item: left.slice(0, colon), check: left.slice(colon + 1), result, detail }
  })

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

const parseItem = (value: unknown, index: number): VerdictItem => {
  if (isObject(value) && !('items' in value)) {
    const { item, check, result, detail, set } = value
    if (text(item) && text(check) && text(detail) && (set === undefined || set === 'hidden' || set === 'visible')
      && (result === 'failed' || result === 'passed' || result === 'not checked')) {
      const hidden = set === 'hidden' || HIDDEN.test(item)
      return { item: item.trim(), set: hidden ? 'hidden' : 'visible', check: check.trim(), result, detail }
    }
  }
  throw new Error(`invalid verdict item ${index + 1}: supply item, check, result and detail with --report`)
}

const factoryItems = (items: VerdictItem[]): VerdictItem[] => {
  const shared: VerdictItem[] = []
  const counts = new Map<ItemResult, number>()
  for (const row of items) {
    if (row.set === 'hidden' || HIDDEN.test(row.check) || HIDDEN.test(row.detail)) {
      counts.set(row.result, (counts.get(row.result) ?? 0) + 1)
    } else shared.push(row)
  }
  for (const [result, count] of counts) {
    shared.push({ item: `Hidden checks (${result})`, set: 'visible', check: 'factory', result, detail: `${count} ${result}` })
  }
  return shared
}

export const verdictEvidence = (receipt: Pick<JournalRecord, 'rule' | 'items' | 'message'>, factory: boolean) => {
  const { rule: status } = receipt
  const rows = receipt.items === undefined && text(receipt.message) && !receipt.message.endsWith('…')
    ? legacyItems(receipt.message) : receipt.items
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('expected at least one verdict item')
  const parsed = rows.map(parseItem)
  const items = factory ? factoryItems(parsed) : parsed
  for (const group of [parsed, items]) {
    if (new Set(group.map((row) => row.item)).size !== group.length) throw new Error('duplicate verdict item')
  }
  const failed = items.filter((row) => row.result === 'failed')
  const unchecked = items.filter((row) => row.result === 'not checked')
  const expected = failed.length ? 'FAIL' : unchecked.length ? 'PASS+NOTES' : 'PASS'
  if (status !== expected) {
    const reason = failed.length ? `failed items (${failed.map((row) => row.item).join(', ')})`
      : unchecked.length ? `not-checked items (${unchecked.map((row) => row.item).join(', ')})` : 'only passing items'
    throw new Error(`cannot record ${status}: evidence has ${reason}; record ${expected}`)
  }
  const message = items.map(({ item, check, result, detail }) =>
    `${item}: ${check} -> ${result === 'passed' && /^passed\b/i.test(detail) ? detail : result + ': ' + detail}`).join('; ')
  return { items, message, rule: status }
}

export const verifierEvidence = (verdict: { items: VerdictItem[]; ts: string }): Evidence[] =>
  verdict.items.filter((row) => row.result !== 'not checked')
    .map(({ item, set, check, result, detail }) => ({
      source: 'verifier', item, set, check, result: result === 'failed' ? `failed: ${detail}` : detail, at: verdict.ts,
    }))

export const verifierNotChecked = (verdict: { items: VerdictItem[] }): string[] =>
  verdict.items.filter((row) => row.result === 'not checked').map((row) => `${row.item}: ${row.detail}`)
