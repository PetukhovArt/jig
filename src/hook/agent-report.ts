import { readFileSync } from 'node:fs'

export const REPORT_STATUSES = ['done', 'issues', 'blocked', 'question'] as const
const STATUS_LINE = new RegExp(`^STATUS: (${REPORT_STATUSES.join('|')})\\b`)
const SECTIONS = ['Done', 'Evidence', 'Not checked']

export const JIG_AGENT = /^jig:/

const HANDBACK_TOOL = 'SubagentHandback'

const handbackOf = (line: string): string | undefined => {
  if (!line.includes(HANDBACK_TOOL)) return undefined
  try {
    const content = (JSON.parse(line) as { message?: { content?: unknown } }).message?.content
    if (!Array.isArray(content)) return undefined
    const call = content.findLast((part: { type?: string; name?: string }) => part.type === 'tool_use' && part.name === HANDBACK_TOOL) as
      | { input?: { message?: unknown } }
      | undefined
    return typeof call?.input?.message === 'string' ? call.input.message : undefined
  } catch {
    return undefined
  }
}

export const handbackReportIn = (transcriptPath: string | undefined): string | undefined => {
  if (transcriptPath === undefined) return undefined
  let text: string
  try {
    text = readFileSync(transcriptPath, 'utf8')
  } catch {
    return undefined
  }
  return text
    .split('\n')
    .map(handbackOf)
    .findLast((message) => message !== undefined)
}

export const reportProblems = (report: string): string[] => {
  const lines = report.split(/\r?\n/)
  const head = lines.find((line) => line.trim() !== '')?.trim() ?? ''
  const problems = STATUS_LINE.test(head) ? [] : [`the first line is not \`STATUS: ${REPORT_STATUSES.join('|')}\``]
  const missing = SECTIONS.filter((section) => !lines.some((line) => new RegExp(`^#*\\s*\\**${section}\\**\\s*:?`, 'i').test(line.trim())))
  if (missing.length > 0) problems.push(`sections missing: ${missing.join(', ')}`)
  return problems
}

export const reportBlock = (problems: readonly string[]): string =>
  `jig/report: ${problems.join('; ')}. Send the report again in the jig agent format: first line \`STATUS: ${REPORT_STATUSES.join('|')}\`, then the sections Done, Evidence (what you ran and saw), Not checked, and Questions when the status is question.`
