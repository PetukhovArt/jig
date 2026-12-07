import type { RiskConfig } from '../core/config'
import { matchGlob } from '../core/glob'
import type { JournalRecord } from '../core/journal'
import { countLines, type FileStat } from '../review/review-plan'

export const RISK_LEVELS = ['low', 'medium', 'high'] as const

export type RiskLevel = (typeof RISK_LEVELS)[number]

export const isRiskLevel = (value: string | undefined): value is RiskLevel => RISK_LEVELS.some((level) => level === value)

const FLOOR: RiskLevel = 'medium'

export interface RiskFloor {
  level: RiskLevel
  reasons: string[]
}

const hits = (files: readonly string[], globs: readonly string[] | undefined): string[] =>
  globs === undefined || globs.length === 0 ? [] : files.filter((file) => matchGlob(file, globs))

export const riskFloor = (config: RiskConfig | undefined, files: readonly string[], stats: readonly FileStat[], root: string): RiskFloor => {
  if (config === undefined) return { level: 'low', reasons: [] }
  const { counted } = countLines(stats, root)
  const reasons = [
    ...hits(files, config.sensitivePaths).map((file) => `sensitive path ${file}`),
    ...hits(files, config.sharedPaths).map((file) => `shared code ${file}`),
    ...(config.maxLines !== undefined && counted > config.maxLines ? [`${counted} changed lines, over risk.maxLines ${config.maxLines}`] : []),
  ]
  return { level: reasons.length === 0 ? 'low' : FLOOR, reasons }
}

const rank = (level: RiskLevel): number => RISK_LEVELS.indexOf(level)

export const higher = (a: RiskLevel, b: RiskLevel): RiskLevel => (rank(a) >= rank(b) ? a : b)

export type RiskVerdict =
  | { type: 'unrated'; floor: RiskFloor; latest?: JournalRecord }
  | { type: 'rated'; floor: RiskFloor; rated: RiskLevel; level: RiskLevel; record: JournalRecord }

export const riskVerdict = (floor: RiskFloor, fresh: JournalRecord | undefined, latest: JournalRecord | undefined): RiskVerdict => {
  const rated = fresh?.rule
  if (fresh === undefined || !isRiskLevel(rated)) return latest === undefined ? { type: 'unrated', floor } : { type: 'unrated', floor, latest }
  return { type: 'rated', floor, rated, level: higher(rated, floor.level), record: fresh }
}

const floorText = (floor: RiskFloor): string => (floor.reasons.length === 0 ? 'no floor' : `floor ${floor.level}: ${floor.reasons.join('; ')}`)

export const RISK_HINT = 'jig pre-mr risk low|medium|high "<each axis with its level; gaps closed; gaps left>"'

export const RISK_ASK = `Rate five axes low, medium or high: alignment with the ask, impact, verification, rollback, error detection. Close every gap you still can (a log line, a missing proof) and rate again; the highest axis is the risk: ${RISK_HINT}`

export const formatRisk = (risk: RiskVerdict): string => {
  if (risk.type === 'unrated') {
    const state = risk.latest === undefined ? 'not rated' : `the last rating at ${risk.latest.ts} predates edits`
    return `Risk: ${state} (${floorText(risk.floor)}). ${RISK_ASK}`
  }
  const raised = risk.level === risk.rated ? '' : `, raised from ${risk.rated}`
  return `Risk: ${risk.level}${raised} (${floorText(risk.floor)}): ${risk.record.message ?? ''}`
}

export const riskJson = (risk: RiskVerdict) =>
  risk.type === 'unrated'
    ? { level: null, floor: risk.floor, ask: RISK_ASK, ...(risk.latest === undefined ? {} : { staleAt: risk.latest.ts }) }
    : { level: risk.level, rated: risk.rated, why: risk.record.message ?? '', at: risk.record.ts, floor: risk.floor }
