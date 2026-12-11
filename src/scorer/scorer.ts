import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { FACTORY_BLUEPRINT } from '../blueprint/check'
import { FrontmatterError, parseStructuredFrontmatter } from '../core/frontmatter'
import { SchemaChecker, unsupportedKeywords } from '../core/json-schema'
import { isObject, type Json } from '../core/validator'
import { roleOf } from '../hook/agent-report'

export const SCORER_SCHEMA = join('schema', 'scorer.schema.json')

export interface ScorerLabel {
  value: string
  score: number
  description?: string
}

export interface Scorer {
  name: string
  description?: string
  stages?: string[]
  roles?: string[]
  labels: ScorerLabel[]
  passingScore: number
  samplingRate?: number
  model?: string
  effort?: string
  rubric: string
  file?: string
}

export interface LearningNoteInput {
  scorer: Scorer
  label: string
  evidence: string
  run?: string | undefined
  stage?: string | undefined
  role?: string | undefined
}

export interface LearningNoteResult {
  pass: boolean
  score: number
  note: string | undefined
}

const loadJson = (file: string): Json => {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isObject(parsed)) throw new Error(`${file} is not a JSON object`)
  return parsed
}

const factoryStageIds = (pluginRoot: string): Set<string> => {
  const file = join(pluginRoot, FACTORY_BLUEPRINT)
  if (!existsSync(file)) return new Set()
  const blueprint = loadJson(file)
  const stages = Array.isArray(blueprint['stages']) ? blueprint['stages'] : []
  return new Set(
    stages
      .filter((entry): entry is Json => isObject(entry) && typeof entry['id'] === 'string')
      .map((entry) => entry['id'] as string),
  )
}

export const discoverScorerFiles = (dirOrFile: string): string[] => {
  const stat = statSync(dirOrFile)
  if (stat.isFile()) return [dirOrFile]
  if (!stat.isDirectory()) return []
  const entries = readdirSync(dirOrFile, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
  const files: string[] = []
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.md') && entry.name.toLowerCase() !== 'readme.md') {
      files.push(join(dirOrFile, entry.name))
    } else if (entry.isDirectory()) {
      const nested = join(dirOrFile, entry.name, 'scorer.md')
      if (existsSync(nested) && statSync(nested).isFile()) files.push(nested)
    }
  }
  return files
}

const displayName = (base: string, file: string): string => {
  const rel = relative(base, file).replaceAll('\\', '/')
  return rel === '' ? file.replaceAll('\\', '/') : rel
}

const validateScorerFile = (
  pluginRoot: string,
  schemaFile: string,
  checker: SchemaChecker,
  knownStages: Set<string>,
  file: string,
  label: string,
): { problems: string[]; scorer?: Scorer } => {
  let parsed
  try {
    parsed = parseStructuredFrontmatter(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error instanceof FrontmatterError) return { problems: [`${label}: frontmatter is invalid (${error.message})`] }
    throw error
  }
  if (parsed === undefined) return { problems: [`${label}: frontmatter is missing`] }

  const problems: string[] = []
  const violations = checker.violations(schemaFile, parsed.data)
  if (violations.length > 0) {
    problems.push(...violations.map((violation) => `${label}: ${violation}`))
    if (parsed.body.trim() === '') problems.push(`${label}: rubric body is empty`)
    return { problems }
  }

  const data = parsed.data as unknown as Omit<Scorer, 'rubric' | 'file'>
  const rubric = parsed.body.trim()
  if (rubric === '') problems.push(`${label}: rubric body is empty`)

  const hasStages = data.stages !== undefined
  const hasRoles = data.roles !== undefined
  if (!hasStages && !hasRoles) problems.push(`${label}: declare either stages or roles`)
  if (hasStages && hasRoles) problems.push(`${label}: declare stages or roles, not both`)

  data.stages?.forEach((stageId, index) => {
    if (!knownStages.has(stageId)) problems.push(`${label}: $.stages[${index}]: unknown stage "${stageId}"`)
  })

  data.roles?.forEach((entry, index) => {
    const role = roleOf(entry)
    if (!/^[\w-]+$/.test(role) || !existsSync(join(pluginRoot, 'agents', `${role}.md`))) {
      problems.push(`${label}: $.roles[${index}]: unknown role "${entry}": no agents/${role}.md`)
    }
  })

  const seenValues = new Set<string>()
  data.labels.forEach((item, index) => {
    if (seenValues.has(item.value)) problems.push(`${label}: $.labels[${index}].value: duplicate label "${item.value}"`)
    seenValues.add(item.value)
  })

  if (!data.labels.some((item) => item.score >= data.passingScore)) {
    problems.push(`${label}: $.labels: no label has score >= passingScore (${data.passingScore})`)
  }
  if (!data.labels.some((item) => item.score < data.passingScore)) {
    problems.push(`${label}: $.labels: no label has score < passingScore (${data.passingScore})`)
  }

  return { problems, scorer: { ...data, rubric, file } }
}

export const scorerProblems = (pluginRoot: string, dirOrFile: string): string[] => {
  const schemaFile = join(pluginRoot, SCORER_SCHEMA)
  const outside = unsupportedKeywords(loadJson(schemaFile))
  if (outside.length > 0) {
    return outside.map((path) => `${SCORER_SCHEMA.replaceAll('\\', '/')}: ${path} is outside the JSON Schema subset jig checks`)
  }
  if (!existsSync(dirOrFile)) return [`${dirOrFile.replaceAll('\\', '/')}: path does not exist`]
  const stat = statSync(dirOrFile)
  const files = discoverScorerFiles(dirOrFile)
  if (files.length === 0) return [`${dirOrFile.replaceAll('\\', '/')}: no scorer files found`]

  const base = stat.isDirectory() ? dirOrFile : process.cwd()
  const checker = new SchemaChecker()
  const knownStages = factoryStageIds(pluginRoot)
  const problems: string[] = []
  const seenNames = new Map<string, string>()

  for (const file of files) {
    const label = displayName(base, file)
    const result = validateScorerFile(pluginRoot, schemaFile, checker, knownStages, file, label)
    problems.push(...result.problems)
    if (result.scorer !== undefined) {
      const existing = seenNames.get(result.scorer.name)
      if (existing !== undefined) {
        problems.push(`${label}: duplicate scorer name "${result.scorer.name}" (already in ${existing})`)
      } else {
        seenNames.set(result.scorer.name, label)
      }
    }
  }
  return problems
}

export const loadScorer = (pluginRoot: string, file: string): Scorer => {
  const schemaFile = join(pluginRoot, SCORER_SCHEMA)
  if (!existsSync(file)) throw new Error(`${file}: file does not exist`)
  const checker = new SchemaChecker()
  const knownStages = factoryStageIds(pluginRoot)
  const label = displayName(process.cwd(), file)
  const result = validateScorerFile(pluginRoot, schemaFile, checker, knownStages, file, label)
  if (result.problems.length > 0 || result.scorer === undefined) {
    throw new Error(result.problems.join('\n'))
  }
  return result.scorer
}

export const shouldSample = (samplingRate: number, seed?: string): boolean => {
  if (!Number.isFinite(samplingRate) || samplingRate < 0 || samplingRate > 100) {
    throw new RangeError(`samplingRate must be a number in [0, 100], got ${samplingRate}`)
  }
  if (samplingRate === 0) return false
  if (samplingRate === 100) return true
  if (seed !== undefined) {
    const digest = createHash('sha256').update(seed).digest()
    const bucket = (digest.readUInt32BE(0) / 0x1_0000_0000) * 100
    return bucket < samplingRate
  }
  return Math.random() * 100 < samplingRate
}

export const toLearningNote = ({ scorer, label, evidence, run, stage, role }: LearningNoteInput): LearningNoteResult => {
  const matched = scorer.labels.find((item) => item.value === label)
  if (matched === undefined) {
    const valid = scorer.labels.map((item) => item.value).join(', ')
    throw new Error(`unknown label "${label}" for scorer "${scorer.name}", expected one of: ${valid}`)
  }
  if (matched.score >= scorer.passingScore) {
    return { pass: true, score: matched.score, note: undefined }
  }
  const detail = matched.description ? ` — ${matched.description}` : ''
  const meta = [
    `Scorer: ${scorer.name}`,
    ...(scorer.description ? [`Description: ${scorer.description}`] : []),
    `Label: ${matched.value} (score ${matched.score} < passingScore ${scorer.passingScore})${detail}`,
    ...(run ? [`Run: ${run}`] : []),
    ...(stage ? [`Stage: ${stage}`] : []),
    ...(role ? [`Role: ${role}`] : []),
  ]
  const note = [
    `# Scorer failure: ${scorer.name}`,
    '',
    ...meta.map((line) => `- ${line}`),
    '',
    '## Evidence',
    '',
    evidence.trim(),
    '',
    '## Rubric',
    '',
    scorer.rubric.trim(),
  ].join('\n')
  return { pass: false, score: matched.score, note }
}
