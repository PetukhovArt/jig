import { existsSync, readFileSync } from 'node:fs'
import { OUTPUT_FORMATS, EXIT_FORMAT, TOOL_NAMES } from '../catalog'
import { parseJsonc } from './jsonc'
import { jigPaths } from './paths'
import { readUi, type UiConfig } from './config-ui'
import { childPath, isObject, required, Validator, type Json } from './validator'

export { childPath, Validator }

export const SEVERITIES = ['off', 'warn', 'error'] as const
export type Severity = (typeof SEVERITIES)[number]

export const JIG_RULE_IDS = ['jig/comments', 'jig/tests'] as const
export type JigRuleId = (typeof JIG_RULE_IDS)[number]
export type RuleId = JigRuleId | `gate/${string}` | `check/${string}`

export const RULE_IDS: readonly JigRuleId[] = JIG_RULE_IDS

export const DEFAULT_SEVERITY: Severity = 'error'

const DEFAULT_SEVERITIES: Partial<Record<JigRuleId, Severity>> = {}

export interface ToolSettings {
  level: Severity
  command?: string
  ignoreRules: string[]
  timeout?: number
}

export type ToolSetting = ToolSettings | false

export const CHECK_STAGES = ['edit', 'stop'] as const
export type CheckStage = (typeof CHECK_STAGES)[number]

export interface CustomCheck {
  name: string
  files: string[]
  on: CheckStage
  run: string
  format: string
  level: Severity
  timeout?: number
}

const RUNTIMES = ['electron', 'tauri', 'browser', 'none'] as const
const VERIFY_RUNTIMES = ['electron', 'tauri', 'browser'] as const
const DEFAULT_PORT_TARGET = '.env'
const MAX_PORT = 65535

export interface PortConfig {
  base: number
  step: number
  target: string
}

export interface SlotEnvConfig {
  key: string
  target: string
}

export interface SlotsConfig {
  worktreesDir: string
  install?: string
  dev?: string
  ready?: string
  runtime?: (typeof RUNTIMES)[number]
  verifyRuntime?: (typeof VERIFY_RUNTIMES)[number]
  linkedPackages?: string[]
  ports?: Record<string, PortConfig>
  slotEnv?: SlotEnvConfig
  instance?: Record<string, unknown>
  clearCache?: string[]
  stand?: StandConfig
}

export interface RemoteStandConfig {
  host: string
  dir: string
}

export interface StandConfig {
  idleMinutes?: number
  leaseMinutes?: number
  remote?: Record<string, RemoteStandConfig>
}

export interface DepsPoolConfig {
  after?: string
}

export interface WorktreeConfig {
  seedExclude?: string[]
  copyFiles?: string[]
  depsPool?: DepsPoolConfig
}

export interface ArchitectureConfig {
  context: string
}

export interface RiskConfig {
  sensitivePaths?: string[]
  sharedPaths?: string[]
  maxLines?: number
}

export const FORGES = ['gitlab', 'github'] as const
export type ForgeName = (typeof FORGES)[number]

export const DECLINE_REPLIES = ['post', 'draft'] as const

export const JIRA_AUTH = ['bearer', 'basic'] as const

export interface JiraProcess {
  url: string
  auth: (typeof JIRA_AUTH)[number]
  tokenEnv: string
  userEnv?: string
  key: string
  statuses: { review: string; returned: string[]; ready?: string }
}

export interface TeamProcess {
  jira?: JiraProcess
  labels?: { review: string; returned: string }
  reviewers?: string[]
}

export interface ReviewCycleConfig {
  processAdapter?: string
  forge?: ForgeName
  declineReplies?: (typeof DECLINE_REPLIES)[number]
  process?: TeamProcess
}

export const FACTORY_REVIEWERS = ['jig', 'external'] as const
export type FactoryReviewer = (typeof FACTORY_REVIEWERS)[number]

export interface FactoryConfig {
  reviewer: FactoryReviewer
}

export interface JigConfig {
  rules: Record<JigRuleId, Severity>
  tools: Record<string, ToolSetting>
  checks: CustomCheck[]
  slots?: SlotsConfig
  worktree?: WorktreeConfig
  reviewCycle?: ReviewCycleConfig
  factory?: FactoryConfig
  ui?: UiConfig
  risk?: RiskConfig
  architecture?: ArchitectureConfig
}

export interface LoadedConfig extends JigConfig {
  files: string[]
  error?: string
  deprecated?: string[]
}

const TOOL_KEYS = ['level', 'command', 'ignoreRules', 'timeout'] as const
const MAX_TIMEOUT_S = 110

const readTimeout = (validator: Validator, value: unknown, path: string): number | undefined =>
  validator.integer(value, path, 1, MAX_TIMEOUT_S)

const readToolSetting = (validator: Validator, value: unknown, path: string): ToolSetting | undefined => {
  if (value === false) return false
  const object = validator.object(value, path, TOOL_KEYS)
  if (object === undefined) return undefined
  const setting: ToolSettings = { level: DEFAULT_SEVERITY, ignoreRules: [] }
  if (object['level'] !== undefined) {
    setting.level = validator.oneOf(object['level'], childPath(path, 'level'), SEVERITIES) ?? DEFAULT_SEVERITY
  }
  if (object['command'] !== undefined) {
    const command = validator.string(object['command'], childPath(path, 'command'))
    if (command !== undefined && command.trim() === '') validator.report(childPath(path, 'command'), 'is empty')
    else if (command !== undefined) setting.command = command
  }
  if (object['ignoreRules'] !== undefined) {
    setting.ignoreRules = validator.strings(object['ignoreRules'], childPath(path, 'ignoreRules')) ?? []
  }
  if (object['timeout'] !== undefined) {
    const timeout = readTimeout(validator, object['timeout'], childPath(path, 'timeout'))
    if (timeout !== undefined) setting.timeout = timeout
  }
  return setting
}

const readNamed = (validator: Validator, root: Json, names: readonly string[]): Record<string, ToolSetting> => {
  const settings: Record<string, ToolSetting> = {}
  for (const name of names) {
    if (!Object.hasOwn(root, name)) continue
    const setting = readToolSetting(validator, root[name], childPath('$', name))
    if (setting !== undefined) {
      settings[name] = setting
    }
  }
  return settings
}

const readGlobs = (validator: Validator, value: unknown, path: string): string[] | undefined =>
  typeof value === 'string' ? [value] : validator.strings(value, path)

const CHECK_KEYS = ['name', 'files', 'on', 'run', 'format', 'level', 'timeout'] as const
const CHECK_NAME = /^[\w.-]+$/
const FILES_TOKEN = '{files}'

const readCheck = (validator: Validator, value: unknown, path: string): CustomCheck | undefined => {
  const object = validator.object(value, path, CHECK_KEYS)
  if (object === undefined || !required(validator, object, path, ['name', 'files', 'on', 'run'])) return undefined
  const before = validator.errors.length
  const name = validator.string(object['name'], childPath(path, 'name'))
  if (name !== undefined && !CHECK_NAME.test(name)) validator.report(childPath(path, 'name'), 'expected letters, digits, ".", "_" or "-"')
  const files = readGlobs(validator, object['files'], childPath(path, 'files'))
  const on = validator.oneOf(object['on'], childPath(path, 'on'), CHECK_STAGES)
  const run = validator.string(object['run'], childPath(path, 'run'))
  if (run !== undefined && !run.includes(FILES_TOKEN)) validator.report(childPath(path, 'run'), `needs the ${FILES_TOKEN} placeholder`)
  const format = object['format'] === undefined ? EXIT_FORMAT : validator.oneOf(object['format'], childPath(path, 'format'), OUTPUT_FORMATS)
  const level = object['level'] === undefined ? DEFAULT_SEVERITY : validator.oneOf(object['level'], childPath(path, 'level'), SEVERITIES)
  const timeout = object['timeout'] === undefined ? undefined : readTimeout(validator, object['timeout'], childPath(path, 'timeout'))
  const isValid = validator.errors.length === before
  if (!isValid || name === undefined || files === undefined || on === undefined || run === undefined || format === undefined || level === undefined) {
    return undefined
  }
  return { name, files, on, run, format, level, ...(timeout !== undefined && { timeout }) }
}

const readChecks = (validator: Validator, value: unknown): CustomCheck[] => {
  if (value === undefined) return []
  if (!Array.isArray(value)) return validator.report('$.checks', 'expected an array') ?? []
  const checks: CustomCheck[] = []
  value.forEach((entry, index) => {
    const path = childPath('$.checks', index)
    const check = readCheck(validator, entry, path)
    if (check === undefined) return
    if (checks.some((other) => other.name === check.name)) {
      validator.report(childPath(path, 'name'), `duplicate check ${check.name}`)
      return
    }
    checks.push(check)
  })
  return checks
}

const readRules = (validator: Validator, value: unknown): Record<JigRuleId, Severity> => {
  const rules = defaultRules()
  if (value === undefined) return rules
  const object = validator.object(value, '$.rules', RULE_IDS)
  if (object === undefined) return rules
  for (const rule of RULE_IDS) {
    if (!Object.hasOwn(object, rule)) continue
    const severity = validator.oneOf(object[rule], childPath('$.rules', rule), SEVERITIES)
    if (severity !== undefined) {
      rules[rule] = severity
    }
  }
  return rules
}

const readStep = (validator: Validator, value: unknown, path: string, keys: readonly string[]): Json | undefined => {
  const object = validator.object(value, path, keys)
  if (object === undefined || !required(validator, object, path, ['base', 'step'])) return undefined
  validator.integer(object['base'], childPath(path, 'base'), 1, MAX_PORT)
  validator.integer(object['step'], childPath(path, 'step'), 1)
  return object
}

const readPorts = (validator: Validator, value: unknown, path: string): Record<string, PortConfig> | undefined => {
  const object = validator.object(value, path, undefined)
  if (object === undefined) return undefined
  const ports: Record<string, PortConfig> = {}
  for (const [key, entry] of Object.entries(object)) {
    const portPath = childPath(path, key)
    const port = readStep(validator, entry, portPath, ['base', 'step', 'target'])
    if (port === undefined) continue
    const target = port['target'] === undefined ? DEFAULT_PORT_TARGET : validator.string(port['target'], childPath(portPath, 'target'))
    ports[key] = { base: port['base'] as number, step: port['step'] as number, target: target ?? DEFAULT_PORT_TARGET }
  }
  return ports
}

const ENV_KEY = /^[A-Za-z_]\w*$/

const readSlotEnv = (validator: Validator, value: unknown, path: string): SlotEnvConfig | undefined => {
  const object = validator.object(value, path, ['key', 'target'])
  if (object === undefined || !required(validator, object, path, ['key'])) return undefined
  const key = validator.string(object['key'], childPath(path, 'key'))
  if (key !== undefined && !ENV_KEY.test(key)) return validator.report(childPath(path, 'key'), 'expected an env variable name')
  const target = object['target'] === undefined ? DEFAULT_PORT_TARGET : validator.string(object['target'], childPath(path, 'target'))
  return key === undefined || target === undefined ? undefined : { key, target }
}

const DEPRECATED_SLOT_KEYS: Readonly<Record<string, string>> = {
  cdp: '"slots.cdp" is ignored: a slot gives ports and environment only; move that port to a slots.ports entry',
}

const SLOT_KEYS = [
  'worktreesDir',
  'install',
  'dev',
  'ready',
  'runtime',
  'verifyRuntime',
  'linkedPackages',
  'ports',
  'slotEnv',
  'instance',
  'clearCache',
  'stand',
] as const
const SLOT_ROOT_KEYS: readonly string[] = [...SLOT_KEYS, ...Object.keys(DEPRECATED_SLOT_KEYS)]

const readRemoteStands = (validator: Validator, value: unknown, path: string): Record<string, RemoteStandConfig> | undefined => {
  const object = validator.object(value, path, undefined)
  if (object === undefined) return undefined
  const remote: Record<string, RemoteStandConfig> = {}
  for (const [slot, raw] of Object.entries(object)) {
    const at = childPath(path, slot)
    if (!/^[1-9]\d*$/.test(slot)) {
      validator.report(at, 'is not a slot number')
      continue
    }
    const stand = validator.object(raw, at, ['host', 'dir'])
    if (stand === undefined || !required(validator, stand, at, ['host', 'dir'])) continue
    const host = validator.string(stand['host'], childPath(at, 'host'))
    const dir = validator.string(stand['dir'], childPath(at, 'dir'))
    if (host !== undefined && dir !== undefined) remote[slot] = { host, dir }
  }
  return remote
}

const readStand = (validator: Validator, value: unknown, path: string): StandConfig | undefined => {
  const object = validator.object(value, path, ['idleMinutes', 'leaseMinutes', 'remote'])
  if (object === undefined) return undefined
  const stand: StandConfig = {}
  for (const key of ['idleMinutes', 'leaseMinutes'] as const) {
    if (object[key] === undefined) continue
    const minutes = validator.integer(object[key], childPath(path, key), 1)
    if (minutes !== undefined) stand[key] = minutes
  }
  if (object['remote'] !== undefined) {
    const remote = readRemoteStands(validator, object['remote'], childPath(path, 'remote'))
    if (remote !== undefined) stand.remote = remote
  }
  return stand
}

const readSlots = (validator: Validator, value: unknown): SlotsConfig | undefined => {
  const path = '$.slots'
  const object = validator.object(value, path, SLOT_ROOT_KEYS)
  if (object === undefined || !required(validator, object, path, ['worktreesDir'])) return undefined
  const at = (key: string): string => childPath(path, key)
  const slots: SlotsConfig = { worktreesDir: validator.string(object['worktreesDir'], at('worktreesDir')) ?? '' }
  const readers: Record<Exclude<(typeof SLOT_KEYS)[number], 'worktreesDir'>, (raw: unknown) => unknown> = {
    install: (raw) => validator.string(raw, at('install')),
    dev: (raw) => validator.string(raw, at('dev')),
    ready: (raw) => validator.string(raw, at('ready')),
    runtime: (raw) => validator.oneOf(raw, at('runtime'), RUNTIMES),
    verifyRuntime: (raw) => validator.oneOf(raw, at('verifyRuntime'), VERIFY_RUNTIMES),
    linkedPackages: (raw) => validator.strings(raw, at('linkedPackages')),
    ports: (raw) => readPorts(validator, raw, at('ports')),
    slotEnv: (raw) => readSlotEnv(validator, raw, at('slotEnv')),
    instance: (raw) => validator.object(raw, at('instance'), undefined),
    clearCache: (raw) => validator.strings(raw, at('clearCache')),
    stand: (raw) => readStand(validator, raw, at('stand')),
  }
  for (const [key, read] of Object.entries(readers)) {
    if (!Object.hasOwn(object, key)) continue
    const parsed = read(object[key])
    if (parsed !== undefined) {
      Object.assign(slots, { [key]: parsed })
    }
  }
  return slots
}

const WORKTREE_LIST_KEYS = ['seedExclude', 'copyFiles'] as const

const readDepsPool = (validator: Validator, value: unknown, path: string): DepsPoolConfig | undefined => {
  const object = validator.object(value, path, ['after'])
  if (object === undefined) return undefined
  if (object['after'] === undefined) return {}
  const after = validator.string(object['after'], childPath(path, 'after'))
  if (after === undefined) return undefined
  if (after.trim() === '') return validator.report(childPath(path, 'after'), 'is empty')
  return { after }
}

const readWorktree = (validator: Validator, value: unknown): WorktreeConfig | undefined => {
  const path = '$.worktree'
  const object = validator.object(value, path, [...WORKTREE_LIST_KEYS, 'depsPool'])
  if (object === undefined) return undefined
  const worktree: WorktreeConfig = {}
  if (object['depsPool'] !== undefined) {
    const depsPool = readDepsPool(validator, object['depsPool'], childPath(path, 'depsPool'))
    if (depsPool !== undefined) worktree.depsPool = depsPool
  }
  for (const key of WORKTREE_LIST_KEYS) {
    if (object[key] === undefined) continue
    const parsed = validator.strings(object[key], childPath(path, key))
    if (parsed !== undefined) {
      worktree[key] = parsed
    }
  }
  return worktree
}

const REVIEW_CYCLE_KEYS = ['processAdapter', 'forge', 'declineReplies', 'process'] as const

const readReviewCycle = (validator: Validator, value: unknown): ReviewCycleConfig | undefined => {
  const path = '$.reviewCycle'
  const object = validator.object(value, path, REVIEW_CYCLE_KEYS)
  if (object === undefined) return undefined
  const reviewCycle: ReviewCycleConfig = {}
  if (object['processAdapter'] !== undefined) {
    const adapter = validator.string(object['processAdapter'], childPath(path, 'processAdapter'))
    if (adapter !== undefined && adapter.trim() === '') validator.report(childPath(path, 'processAdapter'), 'is empty')
    else if (adapter !== undefined) reviewCycle.processAdapter = adapter
  }
  if (object['forge'] !== undefined) {
    const forge = validator.oneOf(object['forge'], childPath(path, 'forge'), FORGES)
    if (forge !== undefined) reviewCycle.forge = forge
  }
  if (object['declineReplies'] !== undefined) {
    const declineReplies = validator.oneOf(object['declineReplies'], childPath(path, 'declineReplies'), DECLINE_REPLIES)
    if (declineReplies !== undefined) reviewCycle.declineReplies = declineReplies
  }
  if (object['process'] !== undefined) {
    const team = readTeamProcess(validator, object['process'], childPath(path, 'process'))
    if (team !== undefined) reviewCycle.process = team
  }
  return reviewCycle
}

const readJira = (validator: Validator, value: unknown, path: string): JiraProcess | undefined => {
  const object = validator.object(value, path, ['url', 'auth', 'tokenEnv', 'userEnv', 'key', 'statuses'])
  if (object === undefined || !required(validator, object, path, ['url', 'tokenEnv', 'statuses'])) return undefined
  const at = (key: string): string => childPath(path, key)
  const statuses = validator.object(object['statuses'], at('statuses'), ['review', 'returned', 'ready'])
  if (statuses === undefined || !required(validator, statuses, at('statuses'), ['review', 'returned'])) return undefined
  const url = validator.string(object['url'], at('url'))
  const tokenEnv = validator.string(object['tokenEnv'], at('tokenEnv'))
  const auth = object['auth'] === undefined ? 'bearer' : validator.oneOf(object['auth'], at('auth'), JIRA_AUTH)
  const userEnv = object['userEnv'] === undefined ? undefined : validator.string(object['userEnv'], at('userEnv'))
  const key = object['key'] === undefined ? '[A-Z][A-Z0-9]+-\\d+' : validator.string(object['key'], at('key'))
  const review = validator.string(statuses['review'], childPath(at('statuses'), 'review'))
  const returned = validator.strings(statuses['returned'], childPath(at('statuses'), 'returned'))
  const ready = statuses['ready'] === undefined ? undefined : validator.string(statuses['ready'], childPath(at('statuses'), 'ready'))
  if (url === undefined || tokenEnv === undefined || auth === undefined || key === undefined || review === undefined || returned === undefined) return undefined
  if (auth === 'basic' && userEnv === undefined) return validator.report(at('userEnv'), 'is required with auth basic')
  return { url, auth, tokenEnv, key, statuses: { review, returned, ...(ready === undefined ? {} : { ready }) }, ...(userEnv === undefined ? {} : { userEnv }) }
}

const readTeamProcess = (validator: Validator, value: unknown, path: string): TeamProcess | undefined => {
  const object = validator.object(value, path, ['jira', 'labels', 'reviewers'])
  if (object === undefined) return undefined
  const team: TeamProcess = {}
  if (object['jira'] !== undefined) {
    const jira = readJira(validator, object['jira'], childPath(path, 'jira'))
    if (jira !== undefined) team.jira = jira
  }
  if (object['labels'] !== undefined) {
    const at = childPath(path, 'labels')
    const labels = validator.object(object['labels'], at, ['review', 'returned'])
    if (labels !== undefined && required(validator, labels, at, ['review', 'returned'])) {
      const review = validator.string(labels['review'], childPath(at, 'review'))
      const returned = validator.string(labels['returned'], childPath(at, 'returned'))
      if (review !== undefined && returned !== undefined) team.labels = { review, returned }
    }
  }
  if (object['reviewers'] !== undefined) {
    const reviewers = validator.strings(object['reviewers'], childPath(path, 'reviewers'))
    if (reviewers !== undefined) team.reviewers = reviewers
  }
  if (team.jira === undefined && team.labels === undefined) return validator.report(path, 'needs jira or labels')
  return team
}

const RISK_PATH_KEYS = ['sensitivePaths', 'sharedPaths'] as const

const readRisk = (validator: Validator, value: unknown): RiskConfig | undefined => {
  const path = '$.risk'
  const object = validator.object(value, path, [...RISK_PATH_KEYS, 'maxLines'])
  if (object === undefined) return undefined
  const risk: RiskConfig = {}
  for (const key of RISK_PATH_KEYS) {
    if (object[key] === undefined) continue
    const globs = validator.strings(object[key], childPath(path, key))
    if (globs !== undefined) risk[key] = globs
  }
  if (object['maxLines'] !== undefined) {
    const maxLines = validator.integer(object['maxLines'], childPath(path, 'maxLines'), 1)
    if (maxLines !== undefined) risk.maxLines = maxLines
  }
  return risk
}

const readArchitecture = (validator: Validator, value: unknown): ArchitectureConfig | undefined => {
  const path = '$.architecture'
  const object = validator.object(value, path, ['context'])
  if (object === undefined || !required(validator, object, path, ['context'])) return undefined
  const context = validator.string(object['context'], childPath(path, 'context'))
  if (context === undefined) return undefined
  if (!context.includes('{file}')) return validator.report(childPath(path, 'context'), 'must hold {file}, the planned file it is asked about')
  return { context }
}

export const defaultRules =(): Record<JigRuleId, Severity> => {
  const rules = {} as Record<JigRuleId, Severity>
  for (const rule of RULE_IDS) {
    rules[rule] = DEFAULT_SEVERITIES[rule] ?? DEFAULT_SEVERITY
  }
  return rules
}

export const defaultConfig = (): JigConfig => ({ rules: defaultRules(), tools: {}, checks: [] })

const SECTION_KEYS = ['$schema', 'rules', 'checks', 'slots', 'worktree', 'reviewCycle', 'factory', 'ui', 'risk', 'architecture'] as const

/** Root keys that earlier versions read and the config still carries: ignored, with a note, so an existing config stays valid. */
const DEPRECATED_KEYS: Readonly<Record<string, string>> = {
  'agent-view': '"agent-view" is ignored: jig no longer names a UI proof tool; UI proof is the ui section, jig ui prove with ui.driver or --collect',
}

/** Root keys: the fixed sections plus every catalog name, so a tool outside the catalog is an unknown key. */
export const ROOT_KEYS: readonly string[] = [...SECTION_KEYS, ...TOOL_NAMES, ...Object.keys(DEPRECATED_KEYS)]

export const validateConfig = (value: unknown): { config: JigConfig; errors: string[]; deprecated: string[] } => {
  const validator = new Validator()
  const root = validator.object(value, '$', ROOT_KEYS)
  if (root === undefined) return { config: defaultConfig(), errors: validator.errors, deprecated: [] }
  if (root['$schema'] !== undefined) {
    validator.string(root['$schema'], '$.$schema')
  }
  const rules = readRules(validator, root['rules'])
  const tools = readNamed(validator, root, TOOL_NAMES)
  const checks = readChecks(validator, root['checks'])
  const slots = root['slots'] === undefined ? undefined : readSlots(validator, root['slots'])
  const worktree = root['worktree'] === undefined ? undefined : readWorktree(validator, root['worktree'])
  const reviewCycle = root['reviewCycle'] === undefined ? undefined : readReviewCycle(validator, root['reviewCycle'])
  const rawFactory = root['factory'] === undefined ? undefined : validator.object(root['factory'], '$.factory', ['reviewer'])
  const reviewer = rawFactory === undefined || !required(validator, rawFactory, '$.factory', ['reviewer'])
    ? undefined
    : validator.oneOf(rawFactory['reviewer'], '$.factory.reviewer', FACTORY_REVIEWERS)
  const ui = root['ui'] === undefined ? undefined : readUi(validator, root['ui'])
  const risk = root['risk'] === undefined ? undefined : readRisk(validator, root['risk'])
  const architecture = root['architecture'] === undefined ? undefined : readArchitecture(validator, root['architecture'])
  const config: JigConfig = {
    rules,
    tools,
    checks,
    ...(slots === undefined ? {} : { slots }),
    ...(worktree === undefined ? {} : { worktree }),
    ...(reviewCycle === undefined ? {} : { reviewCycle }),
    ...(reviewer === undefined ? {} : { factory: { reviewer } }),
    ...(ui === undefined ? {} : { ui }),
    ...(risk === undefined ? {} : { risk }),
    ...(architecture === undefined ? {} : { architecture }),
  }
  const rawSlots = isObject(root['slots']) ? root['slots'] : {}
  const deprecated = [
    ...Object.entries(DEPRECATED_KEYS).flatMap(([key, note]) => (Object.hasOwn(root, key) ? [note] : [])),
    ...Object.entries(DEPRECATED_SLOT_KEYS).flatMap(([key, note]) => (Object.hasOwn(rawSlots, key) ? [note] : [])),
  ]
  return { config, errors: validator.errors, deprecated }
}

const mergeChecks = (shared: unknown, local: unknown): unknown => {
  if (!Array.isArray(shared) || !Array.isArray(local)) return local
  const nameOf = (entry: unknown): string | undefined => {
    const name = isObject(entry) ? entry['name'] : undefined
    return typeof name === 'string' ? name : undefined
  }
  const localNames = new Set(local.map(nameOf).filter((name) => name !== undefined))
  return [...shared.filter((entry) => !localNames.has(nameOf(entry) ?? '')), ...local]
}

/**
 * Local config over shared: objects merge key by key, `checks` merge by name, any other value
 * (an array, a scalar, `false`) replaces the shared one.
 */
export const mergeConfigValues = (shared: unknown, local: unknown, path = '$'): unknown => {
  if (path === '$.checks') return mergeChecks(shared, local)
  if (!isObject(shared) || !isObject(local)) return local
  const merged: Json = { ...shared }
  for (const [key, value] of Object.entries(local)) {
    merged[key] = Object.hasOwn(shared, key) ? mergeConfigValues(shared[key], value, childPath(path, key)) : value
  }
  return merged
}

const failed = (files: string[], error: string): LoadedConfig => ({ ...defaultConfig(), files, error })

const parseText = (text: string, label: string): { value: unknown } | { error: string } => {
  try {
    return { value: parseJsonc(text) }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { error: `${label}$: ${reason}` }
  }
}

const loadValue = (value: unknown, files: string[]): LoadedConfig => {
  const { config, errors, deprecated } = validateConfig(value)
  if (errors.length > 0) return failed(files, errors.join('; '))
  return { ...config, files, ...(deprecated.length === 0 ? {} : { deprecated }) }
}

export const parseConfig = (text: string): LoadedConfig => {
  const parsed = parseText(text, '')
  return 'error' in parsed ? failed([], parsed.error) : loadValue(parsed.value, [])
}

const readOptional = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'utf8') : undefined)

export const loadConfig = (projectRoot: string): LoadedConfig => {
  const paths = jigPaths(projectRoot)
  const sources = [
    { path: paths.config, label: '.jig/config.jsonc: ' },
    { path: paths.localConfig, label: '.jig/config.local.jsonc: ' },
  ].flatMap((source) => {
    const text = readOptional(source.path)
    return text === undefined ? [] : [{ ...source, text }]
  })
  const files = sources.map((source) => source.path)
  if (sources.length === 0) return { ...defaultConfig(), files }
  let merged: unknown = {}
  for (const source of sources) {
    const parsed = parseText(source.text, source.label)
    if ('error' in parsed) return failed(files, parsed.error)
    merged = mergeConfigValues(merged, parsed.value)
  }
  return loadValue(merged, files)
}

export const enabledSetting = (settings: Readonly<Record<string, ToolSetting>>, name: string): ToolSettings | undefined => {
  const setting = settings[name]
  return setting === undefined || setting === false || setting.level === 'off' ? undefined : setting
}
