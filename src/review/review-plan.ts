import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Validator, childPath } from '../core/config'
import { git, gitStatus, gitToplevel } from '../core/git'
import { readJournal } from '../core/journal'
import { testReasons } from '../rules/test-reason'
import { scopeOf as uiScopeOf } from '../pre-mr/ui-requirements'
import { createMatcher } from '../core/glob'
import { parseJsonc } from '../core/jsonc'
import { ensureJigDir, resolvePluginRoot, toSlash } from '../core/paths'
import { listWorktrees } from '../worktree/list'
import { realPath } from '../core/proc'
import { isLockfile } from '../catalog'
import { fileSource, isTestFile } from '../catalog/languages'
import { detectAgent, loadUserConfig, canonicalTier, tierResolver, type TierMap } from '../tiers/tiers'
import { DIFF_PART_MAX_LINES, isUnreviewed, writeDiffFiles, type Audience, type DiffFiles } from './diff-files'
import { estimateLine, estimateReview, finderReader, type Estimate } from './estimate'
import { GROUP_NAME, importEdges, resolveGroups, type Edge, type GroupSpec, type Partition, type PartitionFile } from './partition'
import { DEFAULT_PRICES } from './prices'
import { PROJECT_CONFIG, projectConfigFile, ruleDocuments, rulesFor } from './rule-docs'
import { readReviewedState, rereviewScope, type RereviewScope } from './scope'
import {
  ANGLES,
  CEILINGS,
  EFFORTS,
  GRADE_KEYS,
  LAYOUTS,
  LINES_PER_FINDER,
  MAX_FINDERS,
  MAX_PARALLEL,
  MODES,
  FINDER_KINDS,
  PROJECT_ANGLE_KINDS,
  PROJECT_ANGLE_NAME,
  REMOVED_ANGLES,
  REMOVED_GRADE_KEYS,
  angleNumber,
  isLayout,
  isTier,
  judgeModels,
  planReview,
  stepsFor,
  type Angle,
  type AngleSettings,
  type Grade,
  type JudgeModel,
  type ConcreteLayout,
  type FinderKind,
  type Layout,
  type Mode,
  type Plan,
  type ProjectAngle,
  type SelectorSource,
  type Shape,
  type StepRef,
} from './layout'

type Command = (args: string[]) => number | Promise<number>

export interface FileStat {
  path: string
  added: number
  deleted: number
}

export type Exclusion = 'test' | 'fixture' | 'markdown' | 'lockfile'

export { PROJECT_CONFIG }

const isTestPath = createMatcher(['**/{test,tests,__tests__,_tests_}/**'])
const isFixturePath = createMatcher(['**/{fixture,fixtures,__fixtures__,__snapshots__}/**', '**/*.snap'])
const isMarkdown = createMatcher(['**/*.md'])

export const exclusionOf = (path: string, root?: string): Exclusion | undefined => {
  if (isMarkdown(path)) return 'markdown'
  if (isLockfile(path)) return 'lockfile'
  if (isTestFile(path, root === undefined ? undefined : fileSource(root, path)) || isTestPath(path)) return 'test'
  if (isFixturePath(path)) return 'fixture'
  return undefined
}

export const audienceOf = (path: string, root?: string, testPaths: readonly string[] = []): Audience => {
  const exclusion = exclusionOf(path, root)
  if (exclusion === 'markdown') return 'docs'
  if (exclusion !== undefined || (testPaths.length > 0 && createMatcher([...testPaths])(path))) return 'tests'
  return 'code'
}

const isTestStat = (path: string, root: string, testPaths: readonly string[]): boolean => {
  const exclusion = exclusionOf(path, root)
  return exclusion === 'test' || (exclusion === undefined && audienceOf(path, root, testPaths) === 'tests')
}

export const audiencesFor =(angles: readonly Angle[]): Audience[] => [
  'code',
  ...(angles.includes(16) ? (['tests'] as const) : []),
  ...(angles.includes(15) ? (['docs'] as const) : []),
]

export const parseNumstat = (output: string): FileStat[] => {
  const tokens = output.split('\0')
  const stats: FileStat[] = []
  for (let index = 0; index < tokens.length; index++) {
    const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(tokens[index] ?? '')
    if (match === null) continue
    let path = match[3] ?? ''
    if (path === '') {
      path = tokens[index + 2] ?? ''
      index += 2
    }
    const count = (value: string | undefined): number => (value === undefined || value === '-' ? 0 : Number(value))
    stats.push({ path, added: count(match[1]), deleted: count(match[2]) })
  }
  return stats
}

export const countLines = (stats: readonly FileStat[], root?: string): { lines: number; counted: number; excluded: Record<Exclusion, number> } => {
  const excluded: Record<Exclusion, number> = { test: 0, fixture: 0, markdown: 0, lockfile: 0 }
  let lines = 0
  let counted = 0
  for (const stat of stats) {
    const exclusion = exclusionOf(stat.path, root)
    if (exclusion !== undefined) {
      excluded[exclusion]++
      continue
    }
    lines += stat.added + stat.deleted
    counted++
  }
  return { lines, counted, excluded }
}

export interface ProjectReviewConfig {
  layout: Layout | undefined
  angles: Partial<Record<Angle, AngleSettings>>
  projectAngles: ProjectAngle[]
  grades: Record<string, Grade>
  maxParallel: number
  testPaths: string[]
  partitions: string | undefined
}

const PROJECT_KEYS = ['$schema', 'iterationsMemory', 'discover', 'review', 'mr', 'severity', 'route', 'angles', 'tiers', 'maxParallel', 'layout', 'testPaths', 'partitions']

const readPolicy = (validator: Validator, value: unknown): string | undefined => {
  const text = validator.string(value, '$.partitions')
  if (text === undefined) return undefined
  if (text.trim() === '') return validator.report('$.partitions', 'expected a non-empty text')
  return text.trim()
}

const SETTING_KEYS = ['enabled', 'severityCeiling']
const PROJECT_ANGLE_KEYS = [...SETTING_KEYS, 'file', 'kind']

const readSettings = (validator: Validator, settings: Record<string, unknown>, path: string): AngleSettings => {
  const parsed: AngleSettings = {}
  if (settings['enabled'] !== undefined) {
    if (typeof settings['enabled'] === 'boolean') parsed.enabled = settings['enabled']
    else validator.report(childPath(path, 'enabled'), 'expected a boolean')
  }
  if (settings['severityCeiling'] !== undefined) {
    const ceiling = validator.oneOf(settings['severityCeiling'], childPath(path, 'severityCeiling'), CEILINGS)
    if (ceiling !== undefined) parsed.severityCeiling = ceiling
  }
  return parsed
}

const readProjectAngle = (validator: Validator, name: string, entry: unknown, path: string): ProjectAngle | undefined => {
  const settings = validator.object(entry, path, PROJECT_ANGLE_KEYS)
  if (settings === undefined) return undefined
  const file = validator.string(settings['file'], childPath(path, 'file'))
  const kind = validator.oneOf(settings['kind'], childPath(path, 'kind'), PROJECT_ANGLE_KINDS)
  const parsed = readSettings(validator, settings, path)
  return file === undefined || kind === undefined ? undefined : { name, file, kind, ...parsed }
}

const readAngles = (validator: Validator, value: unknown): Pick<ProjectReviewConfig, 'angles' | 'projectAngles'> => {
  const object = validator.object(value, '$.angles', undefined)
  const angles: Partial<Record<Angle, AngleSettings>> = {}
  const projectAngles: ProjectAngle[] = []
  for (const [key, entry] of Object.entries(object ?? {})) {
    const path = childPath('$.angles', key)
    const angle = angleNumber(key)
    if (angle === undefined && PROJECT_ANGLE_NAME.test(key)) {
      const parsed = readProjectAngle(validator, key, entry, path)
      if (parsed !== undefined) projectAngles.push(parsed)
      continue
    }
    if (angle === undefined && REMOVED_ANGLES.includes(Number(key))) continue
    if (angle === undefined) {
      validator.report(path, `expected an angle number of ${ANGLES.join(', ')} or a project angle name`)
      continue
    }
    const settings = validator.object(entry, path, SETTING_KEYS)
    if (settings !== undefined) angles[angle] = readSettings(validator, settings, path)
  }
  return { angles, projectAngles }
}

const readGrades = (validator: Validator, value: unknown): Record<string, Grade> => {
  const object = validator.object(value, '$.tiers', [...GRADE_KEYS, ...REMOVED_GRADE_KEYS])
  if (object === undefined) return {}
  const grades: Record<string, Grade> = {}
  for (const [key, entry] of Object.entries(object)) {
    if (REMOVED_GRADE_KEYS.includes(key)) continue
    const path = childPath('$.tiers', key)
    const grade = validator.object(entry, path, ['tier', 'effort'])
    if (grade === undefined) continue
    const raw = validator.string(grade['tier'], childPath(path, 'tier'))
    const tier = raw && canonicalTier(raw)
    const effort = validator.oneOf(grade['effort'], childPath(path, 'effort'), EFFORTS)
    if (tier !== undefined && !isTier(tier)) validator.report(childPath(path, 'tier'), 'expected one of pro, balanced, fast')
    if (tier !== undefined && isTier(tier) && effort !== undefined) grades[key] = { tier, effort }
  }
  return grades
}

export const parseProjectConfig = (text: string, label: string): ProjectReviewConfig => {
  const validator = new Validator()
  const root = validator.object(parseJsonc(text), '$', PROJECT_KEYS)
  const { angles, projectAngles } = root?.['angles'] === undefined ? { angles: {}, projectAngles: [] } : readAngles(validator, root['angles'])
  const grades = root?.['tiers'] === undefined ? {} : readGrades(validator, root['tiers'])
  const maxParallel = root?.['maxParallel'] === undefined ? MAX_PARALLEL : validator.integer(root['maxParallel'], '$.maxParallel', 1)
  const layout = root?.['layout'] === undefined ? undefined : validator.oneOf(root['layout'], '$.layout', LAYOUTS)
  const testPaths = root?.['testPaths'] === undefined ? [] : validator.strings(root['testPaths'], '$.testPaths')
  const partitions = root?.['partitions'] === undefined || root['partitions'] === null ? undefined : readPolicy(validator, root['partitions'])
  if (validator.errors.length > 0) throw new Error(`${label}: ${validator.errors.join('; ')}`)
  return { layout, angles, projectAngles, grades, maxParallel: maxParallel ?? MAX_PARALLEL, testPaths: testPaths ?? [], partitions }
}

const loadProjectConfig = (root: string): { label: string; config: ProjectReviewConfig } | undefined => {
  const file = projectConfigFile(root)
  if (file === undefined) return undefined
  const label = file.root === root ? `.jig/${PROJECT_CONFIG}` : `${toSlash(file.root)}/.jig/${PROJECT_CONFIG}`
  const config = parseProjectConfig(readFileSync(file.path, 'utf8'), label)
  const missing = config.projectAngles.filter((angle) => !existsSync(join(file.root, angle.file)))
  if (missing.length > 0) {
    throw new Error(`${label}: ${missing.map((angle) => `${childPath(childPath('$.angles', angle.name), 'file')}: ${angle.file} not found under the repository root`).join('; ')}`)
  }
  return { label, config: { ...config, projectAngles: config.projectAngles.map((angle) => ({ ...angle, file: toSlash(join(file.root, angle.file)) })) } }
}

const firstLine = (text: string): string | undefined => text.split('\n')[0]?.trim() || undefined

const gitLine = (args: string[], root: string): string | undefined => {
  const result = git(args, root)
  return result.ok ? firstLine(result.stdout) : undefined
}

export interface Base {
  ref: string
  mergeBase: string
  source: 'argument' | 'upstream' | 'origin-head'
  stats: FileStat[]
}

const pathspec = (paths: readonly string[]): string[] => (paths.length > 0 ? ['--', ...paths] : [])

const diffStats = (root: string, mergeBase: string, paths: readonly string[]): FileStat[] => {
  const result = git(['diff', '--numstat', '-M', '-z', mergeBase, ...pathspec(paths)], root)
  if (!result.ok) throw new Error(`git diff --numstat failed: ${result.stderr.trim()}`)
  return parseNumstat(result.stdout)
}

export const resolveBase = (root: string, given: string | undefined, command = 'review-plan', paths: readonly string[] = []): Base => {
  const candidates: { ref: string | undefined; source: Base['source'] }[] = given
    ? [{ ref: given, source: 'argument' }]
    : [
        { ref: gitLine(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], root), source: 'upstream' },
        { ref: gitLine(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], root), source: 'origin-head' },
      ]
  let last: Base | undefined
  for (const { ref, source } of candidates) {
    if (ref === undefined) continue
    const mergeBase = gitLine(['merge-base', ref, 'HEAD'], root)
    if (mergeBase === undefined) {
      if (source === 'argument') throw new Error(`no merge base between ${ref} and HEAD`)
      continue
    }
    last = { ref, mergeBase, source, stats: diffStats(root, mergeBase, paths) }
    if (last.stats.length > 0) return last
  }
  if (last !== undefined) return last
  throw new Error(`no base: pass the merge request target, e.g. jig ${command} origin/main`)
}

const addedNewSourceFiles = (root: string, mergeBase: string, paths: readonly string[]): number => {
  const result = git(['diff', '--name-only', '--diff-filter=A', '-M', '-z', mergeBase, ...pathspec(paths)], root)
  if (!result.ok) return 0
  return result.stdout.split('\0').filter((path) => path !== '' && exclusionOf(path, root) === undefined).length
}

const untrackedCount = (root: string, paths: readonly string[]): number =>
  (gitStatus(root, paths) ?? []).filter((entry) => entry.status === '??').length

const shellWord = (word: string): string => (/^[\w./:@=+-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`)

export const diffCommand = (mergeBase: string, paths: readonly string[]): string =>
  ['git', 'diff', mergeBase, ...pathspec(paths)].map(shellWord).join(' ')

/** Files a reader of some angles reads before the hunt: the angle files and the skills they name, absolute. */
export interface Reads {
  angles: string[]
  skills: string[]
  diff: string[]
  rules: string[]
}

export interface GroupingInput {
  files: { path: string; lines: number }[]
  imports: Edge[]
}

export interface ReviewPlanReport {
  base: { ref: string; mergeBase: string; source: Base['source'] }
  files: { counted: number; excluded: Record<Exclusion, number>; untracked: number }
  scope: string[]
  diff: string
  diffFiles: DiffFiles | null
  formula: string
  policy: string | null
  grouping: GroupingInput | null
  layout: { name: Layout; source: LayoutSource }
  shape: Shape
  plan: Plan
  mode: Mode
  state: boolean
  rereview: RereviewScope | null
  skill: string
  steps: StepRef[]
  reads: Record<string, Reads>
  maxParallel: number
  config: string | null
  agent: string
  byEffort: Record<Grade['effort'], TierMap | undefined>
  models: TierMap | undefined
  finderModels: Record<string, string | undefined>
  judge: JudgeModel[]
  estimate: Estimate | null
  run: string
}

export const LAYOUT_ENV = 'JIG_REVIEW_LAYOUT'
export const DEFAULT_LAYOUT: Layout = 'auto'

export type LayoutSource = 'argument' | 'env' | 'config' | 'default'

export const resolveLayout = (argument: string | undefined, env: string | undefined, config: Layout | undefined): { name: Layout; source: LayoutSource } => {
  const given: [string | undefined, LayoutSource, string][] = [
    [argument, 'argument', '--layout'],
    [env, 'env', LAYOUT_ENV],
  ]
  for (const [value, source, label] of given) {
    if (value === undefined || value === '') continue
    if (!isLayout(value)) throw new Error(`unknown layout ${value} in ${label}; expected one of ${LAYOUTS.join(', ')}`)
    return { name: value, source }
  }
  return config === undefined ? { name: DEFAULT_LAYOUT, source: 'default' } : { name: config, source: 'config' }
}

/** The skill names an angle file declares in its `**Skill:**` / `**Skills:**` header. */
export const angleSkills = (text: string): string[] => {
  const header = /\*\*Skills?:\*\*([^\n]*)/.exec(text)?.[1] ?? ''
  return [...header.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '').filter((name) => name !== '')
}

export const readsFor = (pluginRoot: string, angles: readonly Angle[], projectFiles: readonly string[] = []): Reads => {
  const angleDir = join(pluginRoot, 'skills', 'jig-review', 'angles')
  const skillDir = join(pluginRoot, 'skills')
  const names = existsSync(angleDir) ? readdirSync(angleDir) : []
  const files = [
    ...angles.flatMap((angle) => names.filter((name) => name.startsWith(`${angle}.`) && name.endsWith('.md')).map((name) => join(angleDir, name))),
    ...projectFiles,
  ]
  const skills = [...new Set(files.flatMap((file) => angleSkills(readFileSync(file, 'utf8'))))].map((name) => join(skillDir, name, 'SKILL.md')).filter((path) => existsSync(path))
  return { angles: files.map(toSlash), skills: skills.map(toSlash), diff: [], rules: [] }
}

const angleList = (angles: readonly (number | string)[]): string => angles.join('+')

const gradeText = (grade: Grade, models: TierMap | undefined): string => {
  const model = models?.[grade.tier]?.[0]
  return `${grade.tier}/${grade.effort}${model === undefined ? '' : ` ${model}`}`
}

const SELECTOR_NOTES: Readonly<Record<SelectorSource, string>> = {
  argument: '',
  default: ' (default)',
}

const LAYOUT_SOURCE_TEXT: Readonly<Record<LayoutSource, string>> = { argument: '--layout', env: LAYOUT_ENV, config: `.jig/${PROJECT_CONFIG}`, default: 'default' }

const LAYOUT_TEXT: Readonly<Record<ConcreteLayout, string>> = {
  lean: 'a fresh behavior finder per partition (plus a test-reviewer when the partition has changed tests, a ux finder when it has changed UI files, a conventions finder when the project adds convention angles); you judge, a deep judge only for Important',
  solo: 'a fresh behavior finder per partition (plus a test-reviewer when the partition has changed tests, a ux finder when it has changed UI files, a conventions finder when the project adds convention angles) proves its own candidates; no judge subagents',
}

const layoutLine = (report: ReviewPlanReport): string => {
  const { name, source } = report.layout
  const resolved = report.plan.layout
  const chosen = name === 'auto' ? `auto → ${resolved}` : resolved
  return `layout: ${chosen}${source === 'default' ? ' (default)' : ` (from ${LAYOUT_SOURCE_TEXT[source]})`} · ${LAYOUT_TEXT[resolved]}`
}

const stateText = (report: ReviewPlanReport): string => {
  if (report.state) return 'on (merge request known: state file, comment texts, re-review)'
  if (report.mode === 'pre-mr') return 'off (mode pre-mr: track progress in your todo list; run files in the OS temp dir)'
  return 'off (no merge request or --no-state: no state file, no comment texts, no posting; run files in the OS temp dir)'
}

const diffLine = (reads: Reads | undefined): string[] => (reads === undefined || reads.diff.length === 0 ? [] : [`  diff: ${reads.diff.join(' ')}`])

const angleReadLines = (reads: Reads | undefined): string[] =>
  reads === undefined ? [] : [`  read: ${reads.angles.join(' ')}`, ...(reads.skills.length > 0 ? [`  skills: ${reads.skills.join(' ')}`] : [])]

const rulesLine = (reads: Reads | undefined): string[] => (reads === undefined || reads.rules.length === 0 ? [] : [`  rules: ${reads.rules.join(' ')}`])

const runTestsLine = (report: ReviewPlanReport): string[] => {
  const parts = report.plan.partitions.flatMap((partition) => report.diffFiles?.partitions[partition.name]?.tests ?? [])
  return report.plan.partitions.length > 1 && parts.length > 0 ? [`  tests parts of the run: ${parts.join(' ')}`] : []
}

const RUNNER_LINE =
  'runner: the review runs in one review runner, never in the session that asked for it: that session spawns role review-runner with this run and waits for its return; a review runner (a review cycle\'s, or one spawned so) goes on'

const MAX_DIRS = 3

const partitionText = (partition: Partition | undefined): string => {
  if (partition === undefined || partition.files.length === 0) return 'every file'
  const more = partition.dirs.length - MAX_DIRS
  const dirs = `${partition.dirs.slice(0, MAX_DIRS).join(', ')}${more > 0 ? ` +${more} more` : ''}`
  return `${partition.files.length} file${partition.files.length === 1 ? '' : 's'}, ${partition.lines} lines, under ${dirs}`
}

const KIND_TEXT: Readonly<Record<FinderKind, string>> = {
  behavior: 'bugs, state, wire contracts, spec',
  conventions: 'the project angles of kind conventions; reads its rules',
  tests: 'wrong and redundant tests by skill tests; agent jig:test-reviewer, reports only, never deletes',
  ux: 'what the user of the changed UI meets with realistic data, by skill ux; traces each value to its box owner, wrappers included',
}

const policyText = (policy: string): string => policy.split('\n').join('\n  ')

const groupingLines = (report: ReviewPlanReport): string[] => {
  const grouping = report.grouping
  if (grouping === null || report.policy === null) return []
  return [
    `partition policy (${report.config ?? `.jig/${PROJECT_CONFIG}`}): ${policyText(report.policy)}`,
    `group the code files below by the policy: each in exactly one group, at most ${report.maxParallel} groups; tests and documents join their code themselves. Then run this command again with the same arguments plus one --partition <name>=<path>,<path> per group (name: lowercase letters, digits, dashes; a path ending in / takes every changed file under it). That run is the plan: its steps, finders and diff parts; this one has none`,
    'code files (counted lines, path):',
    ...grouping.files.map((file) => `  ${file.lines}\t${file.path}`),
    ...(grouping.imports.length === 0 ? ['imports between them: none'] : ['imports between them:', ...grouping.imports.map(([from, to]) => `  ${from} → ${to}`)]),
  ]
}

const finderLines = (report: ReviewPlanReport): string[] => {
  const { plan } = report
  const byName = new Map(plan.partitions.map((partition) => [partition.name, partition]))
  const lines: string[] = []
  const by = plan.grouping === 'groups' ? 'by --partition' : 'by imports between files and shared directories'
  if (plan.finders.length > 0) lines.push(`partitions: ${plan.partitions.length}, ${by}; a finder traces a link into another partition in the code itself`)
  if (plan.finders.length > 0 && report.policy !== null) lines.push(`partition policy (to every finder, brief item 7): ${policyText(report.policy)}`)
  for (const finder of plan.finders) {
    lines.push(
      `finder ${finder.name}: partition ${finder.partition} (${partitionText(byName.get(finder.partition))}) · ${finder.kind}${finder.role === 'finder' ? '' : ` (role ${finder.role})`}: angles ${angleList([...finder.angles, ...finder.projectAngles])} · ${gradeText(finder, report.byEffort[finder.effort])} · fresh, never a fork`,
    )
    lines.push(...diffLine(report.reads[finder.name]), ...rulesLine(report.reads[finder.name]))
  }
  for (const kind of FINDER_KINDS) {
    const first = plan.finders.find((finder) => finder.kind === kind)
    if (first !== undefined) lines.push(`${kind} finders (${KIND_TEXT[kind]}) read:`, ...angleReadLines(report.reads[first.name]))
    if (first !== undefined && kind === 'tests') lines.push(...runTestsLine(report))
  }
  return lines
}

export const formatReport = (report: ReviewPlanReport): string => {
  const { plan, byEffort } = report
  const excluded = Object.entries(report.files.excluded)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${kind}`)
  const lines = [
    `base: ${report.base.ref} (merge base ${report.base.mergeBase.slice(0, 8)}, from ${report.base.source})`,
    `lines: ${plan.lines} in ${report.files.counted} files${report.scope.length > 0 ? ` (scope: ${report.scope.join(' ')})` : ''}${excluded.length > 0 ? `; excluded: ${excluded.join(', ')}` : ''}${report.files.untracked > 0 ? `; untracked files not counted: ${report.files.untracked} (git add -N to count them)` : ''}`,
    `diff: ${report.diff}`,
    ...(report.diffFiles === null
      ? []
      : [
          `diff files: ${report.diffFiles.index} · ${report.diffFiles.parts.length} part${report.diffFiles.parts.length === 1 ? '' : 's'} of at most ${DIFF_PART_MAX_LINES} lines, each file whole, split by partition, then into code, tests and docs; each reader reads only the parts under its \`diff:\`, never the diff command`,
        ]),
    `run: ${report.run} (the checkpoints of this run carry it; another run never reuses them)`,
    `partitions: ${report.formula}`,
    layoutLine(report),
    `shape: tests ${report.shape.tests ? 'yes' : 'no'} · ui ${report.shape.ui ? 'yes' : 'no'} · new source files ${report.shape.newSourceFiles} · spec ${report.shape.spec ? 'yes' : 'no'}`,
    `selector: ${plan.selection.input}${plan.selection.tokens.length > 0 && plan.selection.input !== plan.selection.tokens.join(',') ? ` → ${plan.selection.tokens.join(',')}` : ''}${SELECTOR_NOTES[plan.selection.source]}`,
    `config: ${report.config ?? 'default'} · agent: ${report.agent} · max parallel subagents: ${report.maxParallel}`,
    `mode: ${report.mode} · state: ${stateText(report)}`,
    ...(report.rereview === null ? [] : [`re-review scope: ${rereviewText(report.rereview)}`]),
    ...(report.estimate === null ? [] : [estimateLine(report.estimate)]),
    '',
  ]
  if (plan.path === 'none') lines.push('finders: none (nothing to review)')
  if (plan.path === 'subagents') lines.push(RUNNER_LINE)
  lines.push(`runner model: pro/medium ${byEffort.medium?.pro?.[0] ?? '(host selection)'} · poster: fast/low ${byEffort.low?.fast?.[0] ?? '(host selection)'}`)
  if (report.rereview) lines.push(`reply judge: ${gradeText(plan.verify, byEffort[plan.verify.effort])}`)
  if (plan.grouping === 'pending') return [...lines, ...groupingLines(report)].join('\n')
  lines.push(...finderLines(report))
  if (plan.deepening !== undefined) lines.push(`deepening: ${gradeText(plan.deepening, byEffort[plan.deepening.effort])}`)
  if (plan.judging === 'self') {
    lines.push('verify: no judge subagents; every finder proves its own candidates, you dedup and apply the verdicts')
  } else {
    lines.push(`verify: you judge every candidate by the gate files; one judge per target model for Important candidates, ${plan.verify.tier}/${plan.verify.effort}`)
    for (const judge of report.judge) {
      lines.push(`  candidates from ${judge.finderModel} → judge ${judge.judgeModel}${judge.same ? ' (same model: one model in the tier)' : ''}`)
    }
    if (report.judge.length === 0) lines.push(`  judge: a ${plan.verify.tier} model other than the finder's`)
  }
  lines.push(`outcome check: ${gradeText(plan.outcome, byEffort[plan.outcome.effort])} · composer: ${gradeText(plan.composer, byEffort[plan.composer.effort])}`)
  if (plan.skipped.length > 0) {
    lines.push(`skipped angles: ${plan.skipped.map((skip) => `${skip.angle} (${skip.reason})`).join(', ')}`)
  }
  lines.push(`output filter: ${plan.outputTokens.length > 0 ? plan.outputTokens.join(',') : 'all findings'}`)
  lines.push('', 'steps for this run (read each when you reach it; no other step file applies):')
  lines.push(...report.steps.map((step) => `  ${report.skill}/${step.file}${step.when === undefined ? '' : ` · ${step.when}`}`))
  return lines.join('\n')
}

export interface ReportOptions {
  base?: string | undefined
  selector?: string | undefined
  layout?: string | undefined
  layoutEnv?: string | undefined
  spec: boolean
  agent?: string | undefined
  mode?: Mode
  mergeRequest?: boolean
  noState?: boolean
  rereview?: boolean
  statePath?: string | undefined
  pluginRoot?: string
  ui?: 'yes' | 'no' | undefined
  paths?: readonly string[]
  partitions?: readonly GroupSpec[] | undefined
}

interface Scoped {
  stats: FileStat[]
  diffBase: string
  paths: string[]
  diffPaths: string[]
  rereview: RereviewScope | null
}

const scopeOf = (root: string, base: Base, paths: readonly string[], statePath: string | undefined): Scoped => {
  if (statePath === undefined) return { stats: base.stats, diffBase: base.mergeBase, paths: [...paths], diffPaths: [...paths], rereview: null }
  const state = readReviewedState(statePath)
  const rereview = rereviewScope(root, state, base.mergeBase)
  const diffBase = rereview.kind === 'patches' && state.last_reviewed_sha !== undefined ? state.last_reviewed_sha : base.mergeBase
  const scoped = rereview.files.map((file) => file.path)
  const renamedFrom = rereview.kind === 'patches' ? rereview.renamed.filter((rename) => scoped.includes(rename.to)).map((rename) => rename.from) : []
  return { stats: rereview.files, diffBase, paths: scoped, diffPaths: [...scoped, ...renamedFrom], rereview }
}

const rereviewText = (scope: RereviewScope): string => {
  if (scope.kind === 'unchanged') return `unchanged: the merge request diff is the reviewed one (${scope.hash.slice(0, 12)}); only the developer's replies can have moved`
  const files = scope.files.map((file) => `${file.path} +${file.added} -${file.deleted}`).join(', ')
  const counted = `${scope.files.length} of ${scope.total} files${files === '' ? '' : `: ${files}`}`
  if (scope.kind === 'full') return `full (${scope.reason}): ${counted}`
  const renamed = scope.renamed.map((rename) => `${rename.from} → ${rename.to}`).join(', ')
  return `patches: ${counted}, the branch's own changes since the last review${renamed === '' ? '' : `; renamed since the last review: ${renamed}`}`
}

const partitionInput = (stats: readonly FileStat[], root: string, testPaths: readonly string[]): PartitionFile[] =>
  stats
    .filter((stat) => !isUnreviewed(stat.path))
    .map((stat) => {
      const kind = audienceOf(stat.path, root, testPaths)
      return { path: stat.path, kind, countedLines: kind === 'code' ? stat.added + stat.deleted : 0 }
    })

export const newRunId = (): string => `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`

const reviewDirOf = (root: string, state: boolean): string => (state ? join(ensureJigDir(listWorktrees(root)[0]?.path ?? root).runs, 'review') : join(tmpdir(), 'jig-review'))

const formulaOf = (plan: Plan, lines: number, policy: boolean): string => {
  if (plan.grouping === 'pending') return 'by the project policy, not by lines: group the code files below, then run again with --partition'
  if (plan.grouping === 'groups') return `${plan.partitions.length} from --partition${policy ? ', grouped by the project policy' : ''}; two finders each`
  return `ceil(${lines}/${LINES_PER_FINDER}) = ${Math.ceil(lines / LINES_PER_FINDER)}, max ${MAX_FINDERS} → N = ${plan.n}, at least 1; two finders each`
}

const isUiTask = (root: string, mergeBase: string, declared: 'yes' | 'no' | undefined): boolean => {
  const commits = git(['rev-list', `${mergeBase}..HEAD`], root)
  const onBranch = new Set([mergeBase, ...(commits.ok ? commits.stdout.split('\n').map((line) => line.trim()).filter(Boolean) : [])])
  const latest = readJournal(root)
    .filter((entry) => entry.kind === 'proof' && entry.rule === 'ui-scope' && entry.head !== undefined && onBranch.has(entry.head))
    .sort((left, right) => right.ts.localeCompare(left.ts))
    .find((entry) => uiScopeOf(entry) !== undefined)
  if (latest !== undefined) return uiScopeOf(latest)?.value === 'ui'
  return declared !== 'no'
}

export const buildReport = (root: string, options: ReportOptions): ReviewPlanReport => {
  const base = resolveBase(root, options.base, 'review-plan', options.paths ?? [])
  const { stats, diffBase, paths, diffPaths, rereview } = scopeOf(root, base, options.paths ?? [], options.statePath)
  const isEmpty = rereview !== null && stats.length === 0
  const untracked = isEmpty ? 0 : untrackedCount(root, paths)
  if (rereview === null) requireScopedChanges(paths, stats.length + untracked, base.ref)
  const { lines, counted, excluded } = countLines(stats, root)
  const project = loadProjectConfig(root)
  const testPaths = project?.config.testPaths ?? []
  const shape: Shape = {
    tests: stats.some((stat) => stat.added > 0 && isTestStat(stat.path, root, testPaths)),
    ui: isUiTask(root, base.mergeBase, options.ui),
    newSourceFiles: isEmpty ? 0 : addedNewSourceFiles(root, diffBase, diffPaths),
    spec: options.spec,
  }
  const layout = resolveLayout(options.layout, options.layoutEnv, project?.config.layout)
  const files = partitionInput(stats, root, testPaths)
  const edges = importEdges(
    root,
    files.filter((file) => file.kind !== 'docs').map((file) => file.path),
  )
  const maxParallel = project?.config.maxParallel ?? MAX_PARALLEL
  const policy = project?.config.partitions
  const groups = options.partitions === undefined ? undefined : resolveGroups(options.partitions, files, maxParallel)
  const plan = planReview({
    lines,
    shape,
    layout: layout.name,
    selector: options.selector,
    angles: project?.config.angles ?? {},
    projectAngles: project?.config.projectAngles ?? [],
    grades: project?.config.grades ?? {},
    rereview: options.rereview === true || rereview !== null,
    files,
    edges,
    groups,
    policy: policy !== undefined,
  })
  const pending = plan.grouping === 'pending'
  const code = new Set(files.filter((file) => file.kind === 'code').map((file) => file.path))
  const loaded = loadUserConfig()
  if (loaded.error !== undefined) throw new Error(`${loaded.label}: ${loaded.error}`)
  const agent = detectAgent(options.agent)
  const resolve = tierResolver(agent, loaded.config)
  const byEffort = { low: resolve('low', true), medium: resolve('medium', true), high: resolve('high', true) }
  const models = byEffort.medium
  const finderModels = Object.fromEntries(plan.finders.map((finder) => [finder.name, byEffort[finder.effort]?.[finder.tier]?.[0]]))
  const verify = byEffort[plan.verify.effort]
  const verifyModels = [...(verify?.[plan.verify.tier] ?? []), ...(plan.verify.tier === 'pro' ? verify?.balanced ?? [] : [])]
  const usedModels = Object.values(finderModels).filter((model): model is string => model !== undefined)
  const run = newRunId()
  const mode = options.mode ?? 'review'
  const state = mode === 'review' && options.mergeRequest === true && options.noState !== true
  const pluginRoot = options.pluginRoot ?? resolvePluginRoot()
  const diffFiles =
    plan.path === 'none' || pending ? null : writeDiffFiles(root, [diffBase, ...pathspec(diffPaths)], reviewDirOf(root, state), (path) => audienceOf(path, root, testPaths), plan.partitions,
      mode === 'pre-mr' && shape.tests ? testReasons(root) : undefined)
  const partsOf = (partition: string | undefined, angles: readonly Angle[]): string[] => {
    if (diffFiles === null) return []
    const own = partition === undefined ? diffFiles.audiences : diffFiles.partitions[partition]
    return own === undefined ? [] : audiencesFor(angles).flatMap((audience) => own[audience])
  }
  const ruleInputs = ruleDocuments(root, stats.map((stat) => stat.path), process.env)
  const filesOf = (partition: string | undefined): string[] => plan.partitions.filter((own) => partition === undefined || own.name === partition).flatMap((own) => own.files)
  const projectFiles = (kind: FinderKind): string[] => plan.projectAngles.filter((angle) => angle.kind === kind).map((angle) => angle.file)
  const readsOf = (partition: string, kind: FinderKind, angles: readonly Angle[]): Reads => ({
    ...readsFor(pluginRoot, angles, projectFiles(kind)),
    diff: kind === 'ux' ? diffFiles?.ui[partition] ?? [] : partsOf(partition, angles),
    rules: kind === 'conventions' ? rulesFor(ruleInputs, filesOf(partition)) : [],
  })
  const readers: [string, Reads][] = plan.finders.map((finder) => [finder.name, readsOf(finder.partition, finder.kind, finder.angles)])
  const byPartition = new Map(plan.partitions.map((partition) => [partition.name, partition.lines]))
  const finderReaders = plan.finders.map((finder) => finderReader(byPartition.get(finder.partition) ?? 0, finderModels[finder.name]))
  return {
    base: { ref: base.ref, mergeBase: base.mergeBase, source: base.source },
    files: { counted, excluded, untracked },
    scope: [...paths],
    diff: diffCommand(diffBase, diffPaths),
    diffFiles,
    formula: formulaOf(plan, lines, policy !== undefined),
    policy: policy ?? null,
    grouping: pending
      ? {
          files: files.filter((file) => file.kind === 'code').map((file) => ({ path: file.path, lines: file.countedLines })),
          imports: edges.filter(([from, to]) => code.has(from) && code.has(to)),
        }
      : null,
    layout,
    shape,
    plan,
    mode,
    state,
    rereview,
    skill: toSlash(join(pluginRoot, 'skills', 'jig-review')),
    steps: stepsFor(plan, mode, state),
    reads: Object.fromEntries(readers),
    maxParallel,
    config: project?.label ?? null,
    agent,
    models,
    byEffort,
    finderModels,
    judge: plan.judging === 'self' ? [] : judgeModels(usedModels, verifyModels),
    run,
    estimate: plan.path === 'none' || pending ? null : estimateReview(finderReaders, { ...DEFAULT_PRICES, ...loaded.config.prices }),
  }
}

const isMode = (value: string): value is Mode => (MODES as readonly string[]).includes(value)
const USAGE =
  'usage: jig review-plan [<base>] [--selector full|quick|auto|<tokens>] [--layout auto|lean|solo] [--spec] [--ui yes|no] [--mode review|pre-mr] [--mr] [--no-state] [--rereview] [--state <path>] [--partition <name>=<path>,<dir>/...]... [--agent <id>] [--json] [-- <pathspec>...]'

export const parseGroupSpec = (text: string): GroupSpec => {
  const separator = text.indexOf('=')
  const name = separator === -1 ? '' : text.slice(0, separator).trim()
  if (!GROUP_NAME.test(name)) throw new Error(`--partition ${text}: expected <name>=<path>,<path> with a name of lowercase letters, digits and dashes`)
  const entries = text
    .slice(separator + 1)
    .split(',')
    .map((entry) => toSlash(entry.trim()).replace(/^\.\//, ''))
    .filter((entry) => entry !== '')
  return { name, entries }
}

export const splitPathspec = (args: readonly string[]): { options: string[]; paths: string[] | undefined } => {
  const separator = args.indexOf('--')
  return separator === -1 ? { options: [...args], paths: undefined } : { options: args.slice(0, separator), paths: args.slice(separator + 1) }
}

export const toRootPaths = (root: string, cwd: string, paths: readonly string[]): string[] => {
  const from = realPath(cwd)
  return paths.map((path) => {
    if (path.startsWith(':')) return path
    const fromRoot = toSlash(relative(realPath(root), resolve(from, path)))
    if (fromRoot === '..' || fromRoot.startsWith('../') || isAbsolute(fromRoot)) throw new Error(`${path} is outside the repository`)
    return fromRoot === '' ? '.' : fromRoot
  })
}

export const requireScopedChanges = (paths: readonly string[], changed: number, baseRef: string): void => {
  if (paths.length > 0 && changed === 0) throw new Error(`nothing changed against ${baseRef} under ${paths.join(' ')}; paths after -- are relative to the current directory`)
}

export const runReviewPlan: Command = (args) => {
  const split = splitPathspec(args)
  if (split.paths?.length === 0) throw new Error(`no path after --; ${USAGE}`)
  const { values, positionals } = parseArgs({
    args: split.options,
    allowPositionals: true,
    strict: true,
    options: {
      selector: { type: 'string' },
      layout: { type: 'string' },
      spec: { type: 'boolean' },
      agent: { type: 'string' },
      mode: { type: 'string' },
      mr: { type: 'boolean' },
      'no-state': { type: 'boolean' },
      rereview: { type: 'boolean' },
      state: { type: 'string' },
      partition: { type: 'string', multiple: true },
      json: { type: 'boolean' },
      ui: { type: 'string' },
    },
  })
  if (positionals.length > 1) throw new Error(USAGE)
  if (values.ui !== undefined && values.ui !== 'yes' && values.ui !== 'no') throw new Error(`--ui takes yes or no; ${USAGE}`)
  const mode = values.mode ?? 'review'
  if (!isMode(mode)) throw new Error(`unknown mode ${mode}; ${USAGE}`)
  const root = gitToplevel(process.cwd())
  if (root === undefined) throw new Error('not inside a git repository')
  const paths = toRootPaths(root, process.cwd(), split.paths ?? [])
  const report = buildReport(root, {
    base: positionals[0],
    selector: values.selector,
    layout: values.layout,
    layoutEnv: process.env[LAYOUT_ENV],
    spec: values.spec === true,
    agent: values.agent,
    mode,
    mergeRequest: values.mr === true,
    noState: values['no-state'] === true,
    rereview: values.rereview === true,
    statePath: values.state,
    paths,
    partitions: values.partition?.map(parseGroupSpec),
    ui: values.ui,
  })
  process.stdout.write(`${values.json ? JSON.stringify(report) : formatReport(report)}\n`)
  return 0
}
