import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'
import { parseFrontmatter, type FrontmatterValue } from '../core/frontmatter'
import { git } from '../core/git'
import { createMatcher } from '../core/glob'
import { toSlash } from '../core/paths'
import { listWorktrees } from '../worktree/list'

export const RULES_DIR = '.jig/rules'
export const RULE_KINDS = ['decision', 'ui', 'architecture'] as const
export type RuleKind = (typeof RULE_KINDS)[number]

export type RuleSource = 'team' | 'personal'

export interface PolicyRule {
  id: string
  kind: RuleKind
  paths: string[]
  why: string
  evidence: string[]
  text: string
  source: RuleSource
  fileFromRoot: string
  missingEvidence: string[]
}

export interface RuleConflict {
  id: string
  team: string
  personal: string
  question: string
}

export interface RuleSet {
  rules: PolicyRule[]
  conflicts: RuleConflict[]
  problems: string[]
}

const listOf = (value: FrontmatterValue | undefined): string[] =>
  typeof value === 'string' ? (value.trim() === '' ? [] : [value.trim()]) : Array.isArray(value) ? value.map((item) => item.trim()).filter(Boolean) : []

const textOf = (value: FrontmatterValue | undefined): string => (typeof value === 'string' ? value.trim() : '')

const withoutLineRange = (evidence: string): string => evidence.replace(/:\d+(?:-\d+)?$/, '')

const ignoredRuleFiles = (root: string): Set<string> => {
  const result = git(['-c', 'core.quotePath=false', 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', RULES_DIR], root)
  return new Set(result.ok ? result.stdout.split('\0').filter(Boolean) : [])
}

const ruleFiles = (root: string): string[] => {
  const dir = join(root, RULES_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => `${RULES_DIR}/${name}`)
}

const readRule = (root: string, file: string, source: RuleSource): PolicyRule | string => {
  let parsed
  try {
    parsed = parseFrontmatter(readFileSync(join(root, file), 'utf8'))
  } catch (error) {
    return `${file}: ${error instanceof Error ? error.message : String(error)}`
  }
  if (parsed === undefined) return `${file}: no frontmatter (id, kind, paths, why, evidence)`
  const { data, body } = parsed
  const id = textOf(data['id'])
  const kind = textOf(data['kind'])
  const paths = listOf(data['paths'])
  const why = textOf(data['why'])
  const evidence = listOf(data['evidence'])
  const lacking = [id === '' && 'id', paths.length === 0 && 'paths', why === '' && 'why', evidence.length === 0 && 'evidence'].filter(Boolean)
  if (lacking.length > 0) return `${file}: no ${lacking.join(', ')}`
  if (!(RULE_KINDS as readonly string[]).includes(kind)) return `${file}: kind "${kind}" is not one of ${RULE_KINDS.join(', ')}`
  const missingEvidence = evidence.filter((item) => !existsSync(join(root, withoutLineRange(item))))
  return { id, kind: kind as RuleKind, paths, why, evidence, text: body.trim(), source, fileFromRoot: file, missingEvidence }
}

const readLayers = (root: string): { team: PolicyRule[]; personal: PolicyRule[]; problems: string[] } => {
  const files = ruleFiles(root)
  const ignored = files.length === 0 ? new Set<string>() : ignoredRuleFiles(root)
  const read = files.map((file) => readRule(root, file, ignored.has(file) ? 'personal' : 'team'))
  const rules = read.filter((item): item is PolicyRule => typeof item !== 'string')
  return {
    team: rules.filter((rule) => rule.source === 'team'),
    personal: rules.filter((rule) => rule.source === 'personal'),
    problems: read.filter((item): item is string => typeof item === 'string'),
  }
}

const sameDir = (a: string, b: string): boolean => toSlash(a).toLowerCase() === toSlash(b).toLowerCase()

const mainCheckoutOf = (root: string): string | undefined => {
  try {
    return listWorktrees(root)[0]?.path
  } catch {
    return undefined
  }
}

export const loadRules = (root: string): RuleSet => {
  const own = readLayers(root)
  const mainRoot = mainCheckoutOf(root)
  const personalOfMain = mainRoot === undefined || sameDir(mainRoot, root) ? [] : readLayers(mainRoot).personal
  const personal = [...own.personal, ...personalOfMain.filter((rule) => !own.personal.some((mine) => mine.id === rule.id))]
  const teamById = new Map(own.team.map((rule) => [rule.id, rule]))
  const conflicts = personal.flatMap((rule): RuleConflict[] => {
    const team = teamById.get(rule.id)
    if (team === undefined) return []
    const question = `Your personal rule ${rule.id} (${rule.fileFromRoot}) has the id of a team rule (${team.fileFromRoot}), and the team rule applies. Drop the personal rule, rename it, or propose the change to the team?`
    return [{ id: rule.id, team: team.fileFromRoot, personal: rule.fileFromRoot, question }]
  })
  return { rules: [...own.team, ...personal.filter((rule) => !teamById.has(rule.id))], conflicts, problems: own.problems }
}

const fromRoot = (root: string, file: string): string => toSlash(isAbsolute(file) ? relative(root, file) : file).replace(/^\.\//, '')

export interface Policy {
  rules: PolicyRule[]
  questions: RuleConflict[]
  stale: { id: string; file: string; missingEvidence: string[] }[]
}

export const policyFor = (root: string, kind: RuleKind | 'all', files: readonly string[]): Policy => {
  const set = loadRules(root)
  const targets = files.map((file) => fromRoot(root, file))
  const applies = (rule: PolicyRule): boolean => (kind === 'all' || rule.kind === kind) && targets.some(createMatcher(rule.paths))
  const matched = set.rules.filter(applies)
  const conflicting = set.conflicts.filter((conflict) => set.rules.some((rule) => rule.id === conflict.id && applies(rule)))
  return {
    rules: matched.filter((rule) => rule.missingEvidence.length === 0),
    questions: conflicting,
    stale: matched.filter((rule) => rule.missingEvidence.length > 0).map((rule) => ({ id: rule.id, file: rule.fileFromRoot, missingEvidence: rule.missingEvidence })),
  }
}

export const formatPolicy = (policy: Policy): string => {
  const rules = policy.rules.map(
    (rule) => `## ${rule.id} (${rule.kind}, ${rule.source}, ${rule.fileFromRoot})\nApplies to: ${rule.paths.join(', ')}\nWhy: ${rule.why}\n\n${rule.text}`,
  )
  const questions = policy.questions.map((conflict) => `question: ${conflict.question}`)
  const stale = policy.stale.map((rule) => `stale, left out: ${rule.id} (${rule.file}): evidence ${rule.missingEvidence.join(', ')} is gone`)
  const blocks = [...rules, ...questions, ...stale]
  return blocks.length === 0 ? 'no project rules apply\n' : `${blocks.join('\n\n')}\n`
}
