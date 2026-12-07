import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SchemaChecker } from '../core/json-schema'

export const REPORT_STATUSES = ['done', 'issues', 'blocked', 'question'] as const
const STATUS_LINE = new RegExp(`^STATUS: (${REPORT_STATUSES.join('|')})\\b`)
const JSON_BLOCK = /```json[^\S\r\n]*\r?\n([\s\S]*?)\r?\n[^\S\r\n]*```/g

export const JIG_AGENT = /^jig:/
const ROLE_PREFIX = /^jig[:-]/

export const ROLE_ENV = 'JIG_ROLE'

export const REPORTS_DIR = join('schema', 'reports')
const COMMON_SCHEMA = 'report.schema.json'

export const roleOf = (agentType: string): string => agentType.trim().replace(ROLE_PREFIX, '')

export const reportSchemaFile = (pluginRoot: string, role: string): string => {
  const own = join(pluginRoot, REPORTS_DIR, `${role}.schema.json`)
  return /^[\w-]+$/.test(role) && existsSync(own) ? own : join(pluginRoot, REPORTS_DIR, COMMON_SCHEMA)
}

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

export const reportBlockOf = (report: string): string | undefined => [...report.matchAll(JSON_BLOCK)].at(-1)?.[1]

export const reportProblems = (report: string, schemaFile: string): string[] => {
  const head = report.split(/\r?\n/).find((line) => line.trim() !== '')?.trim() ?? ''
  const status = STATUS_LINE.exec(head)?.[1]
  const problems = status === undefined ? [`the first line is not \`STATUS: ${REPORT_STATUSES.join('|')}\``] : []
  const block = reportBlockOf(report)
  if (block === undefined) return [...problems, 'no ```json block ends the report']
  let data: unknown
  try {
    data = JSON.parse(block)
  } catch (error) {
    return [...problems, `the json block does not parse: ${(error as Error).message}`]
  }
  problems.push(...new SchemaChecker().violations(schemaFile, data))
  const blockStatus = (data as { status?: unknown } | null)?.status
  if (status !== undefined && typeof blockStatus === 'string' && blockStatus !== status) {
    problems.push(`$.status: "${blockStatus}" differs from the STATUS line "${status}"`)
  }
  return problems
}

export const roleReportContract = (role: string, schemaFile: string): string =>
  `jig: this session runs role ${role}. Your last message is the report: first line \`STATUS: ${REPORT_STATUSES.join('|')}\`, the role's output, then one \`\`\`json block that matches ${schemaFile.replace(/\\/g, '/')}: \`status\` (as STATUS), \`summary\`, \`evidence\` (strings: a command and its output), \`notChecked\` (strings), \`decisions\` (objects: \`decision\`, \`why\`, \`reversible\`, \`by\` agent|human|rule), \`questions\` (objects: \`question\`, \`options\`, \`recommendation\`, \`why\`), then the role's own fields. The Stop hook sends a report that does not match back once.`

export const reportBlock = (problems: readonly string[], schemaFile: string): string =>
  `jig/report: ${problems.join('; ')}. Send the report again: first line \`STATUS: ${REPORT_STATUSES.join('|')}\`, the role's output, then one \`\`\`json block that matches ${schemaFile.replace(/\\/g, '/')} (status, summary, evidence, notChecked, decisions, questions and the role's own fields).`
