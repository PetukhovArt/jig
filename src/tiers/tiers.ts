import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { catalog } from './catalog/resolve.mjs'
import { parseArgs } from 'node:util'
import { Validator, childPath } from '../core/config'
import { parseJsonc } from '../core/jsonc'

type Command = (args: string[]) => number | Promise<number>

export const TIERS = ['max', 'pro', 'balanced', 'fast'] as const
export type Tier = (typeof TIERS)[number]
export type TierMap = Partial<Record<Tier, string[]>>

/** Estimated list price of a model family, US dollars per million tokens. */
export interface Price {
  input: number
  output: number
}

export interface UserConfig {
  tiers: Record<string, TierMap>
  prices: Record<string, Price>
}

export interface LoadedUserConfig {
  path: string
  label: string
  config: UserConfig
  error?: string
}

export const UNKNOWN_AGENT = 'unknown'

const USER_CONFIG_ENV = 'JIG_USER_CONFIG'
const AGENT_OVERRIDE_ENV = 'JIG_AGENT'
const DEFAULT_LABEL = '~/.jig/config.jsonc'
const AGENT_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const NO_MAPPING =
  'no mapping: choose a model that fits the tier (max = explicit only, pro = complex reasoning, balanced = everyday work, fast = mechanical work)'

export const canonicalTier = (key: string) => key === 'deep' ? 'pro' : key === 'standard' ? 'balanced' : key

const AGENT_ENV: readonly { agent: string; vars: readonly string[] }[] = [
  { agent: 'claude', vars: ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT'] },
  { agent: 'agy', vars: ['ANTIGRAVITY_AGENT', 'ANTIGRAVITY_CLI_ALIAS'] },
  { agent: 'codex', vars: ['CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED'] },
  { agent: 'opencode', vars: ['OPENCODE'] },
  { agent: 'cursor', vars: ['CURSOR_AGENT', 'CURSOR_VERSION'] },
  { agent: 'agy', vars: ['PLUGIN_ROOT'] },
]

const emptyUserConfig = (): UserConfig => ({ tiers: {}, prices: {} })

const readModels = (validator: Validator, value: unknown, path: string): string[] | undefined => {
  const models = validator.strings(value, path)
  if (models === undefined) return undefined
  if (models.length === 0) return validator.report(path, 'expected a non-empty array of strings')
  const before = validator.errors.length
  models.forEach((model, index) => {
    if (model === '') {
      validator.report(childPath(path, index), 'expected a non-empty string')
    }
  })
  return validator.errors.length === before ? models : undefined
}

const readTierMap = (validator: Validator, value: unknown, path: string): TierMap | undefined => {
  const object = validator.object(value, path, [...TIERS, 'deep', 'standard'])
  if (object === undefined) return undefined
  const map: TierMap = {}
  for (const tier of TIERS) {
    const key = Object.hasOwn(object, tier) ? tier : Object.keys(object).find(name => canonicalTier(name) === tier)
    if (!key) continue
    const models = readModels(validator, object[key], childPath(path, key))
    if (models !== undefined) {
      map[tier] = models
    }
  }
  return map
}

const readTiers = (validator: Validator, value: unknown): Record<string, TierMap> => {
  const path = '$.tiers'
  const object = validator.object(value, path, undefined)
  if (object === undefined) return {}
  const tiers: Record<string, TierMap> = {}
  for (const [agent, entry] of Object.entries(object)) {
    const agentPath = childPath(path, agent)
    if (!AGENT_ID.test(agent)) {
      validator.report(agentPath, 'expected a kebab-case agent id')
      continue
    }
    const map = readTierMap(validator, entry, agentPath)
    if (map !== undefined) {
      tiers[agent] = map
    }
  }
  return tiers
}

const readPrices = (validator: Validator, value: unknown): Record<string, Price> => {
  const path = '$.prices'
  const object = validator.object(value, path, undefined)
  if (object === undefined) return {}
  const prices: Record<string, Price> = {}
  for (const [model, entry] of Object.entries(object)) {
    const modelPath = childPath(path, model)
    const price = validator.object(entry, modelPath, ['input', 'output'])
    if (price === undefined) continue
    const input = validator.amount(price['input'], childPath(modelPath, 'input'))
    const output = validator.amount(price['output'], childPath(modelPath, 'output'))
    if (input !== undefined && output !== undefined) prices[model] = { input, output }
  }
  return prices
}

const validateUserConfig = (value: unknown): { config: UserConfig; errors: string[] } => {
  const validator = new Validator()
  const root = validator.object(value, '$', ['$schema', 'tiers', 'prices'])
  if (root === undefined) return { config: emptyUserConfig(), errors: validator.errors }
  if (root['$schema'] !== undefined) {
    validator.string(root['$schema'], '$.$schema')
  }
  const tiers = root['tiers'] === undefined ? {} : readTiers(validator, root['tiers'])
  const prices = root['prices'] === undefined ? {} : readPrices(validator, root['prices'])
  return { config: { tiers, prices }, errors: validator.errors }
}

const parseUserConfig = (text: string): { config: UserConfig; error?: string } => {
  let value: unknown
  try {
    value = parseJsonc(text)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { config: emptyUserConfig(), error: `$: ${reason}` }
  }
  const { config, errors } = validateUserConfig(value)
  if (errors.length > 0) return { config: emptyUserConfig(), error: errors.join('; ') }
  return { config }
}

export const loadUserConfig = (env: NodeJS.ProcessEnv = process.env): LoadedUserConfig => {
  const override = env[USER_CONFIG_ENV]
  const path = override || join(homedir(), '.jig', 'config.jsonc')
  const label = override || DEFAULT_LABEL
  if (!existsSync(path)) return { path, label, config: emptyUserConfig() }
  return { path, label, ...parseUserConfig(readFileSync(path, 'utf8')) }
}

export const detectAgent = (flag: string | undefined, env: NodeJS.ProcessEnv = process.env): string => {
  const id = flag?.trim() || env[AGENT_OVERRIDE_ENV]?.trim()
  if (id === 'claude-code') return 'claude'
  if (id === 'codex-cli') return 'codex'
  if (id === 'antigravity' || id === 'antigravity-cli') return 'agy'
  if (id) return id
  const match = AGENT_ENV.find(({ vars }) => vars.some((name) => Boolean(env[name])))
  return match?.agent ?? UNKNOWN_AGENT
}

export const tierResolver = (agent: string, userConfig: UserConfig) => {
  const select = catalog(agent)
  return (effort: string, review = false): TierMap | undefined => {
    const map: TierMap = {}
    const pins = userConfig.tiers[agent]
    for (const tier of TIERS) {
      if (review && tier === 'max') continue
      const list = pins?.[tier] ?? []
      for (const id of list) {
        if (review && (pins?.max?.includes(id) || select.isMax(id))) {
          throw new Error('Review excludes Max: ' + id + ' is mapped to ' + tier)
        }
      }
      const compatible = list.filter(id => select.supports(id, effort, tier))
      if (!compatible.length) {
        const model = select(tier, effort)
        if (model && !(review && pins?.max?.includes(model))) compatible.push(model)
      }
      if (compatible.length) map[tier] = compatible
    }
    return Object.keys(map).length ? map : undefined
  }
}

export const resolveTiers = (agent: string, config: UserConfig) => tierResolver(agent, config)('medium')

export const isUserMapped = (agent: string, userConfig: UserConfig): boolean => Object.hasOwn(userConfig.tiers, agent)

export const tierEntries = (tiers: TierMap): [Tier, string[]][] =>
  TIERS.flatMap((tier): [Tier, string[]][] => {
    const models = tiers[tier]
    return models === undefined ? [] : [[tier, models]]
  })

const formatTiers = (agent: string, tiers: TierMap | undefined): string => {
  const head = `agent: ${agent}`
  if (tiers === undefined) return `${head}\n${NO_MAPPING}`
  const lines = tierEntries(tiers).map(([tier, models]) => `${tier}: ${models.join(', ')}`)
  return [head, ...lines].join('\n')
}

export const runTiers: Command = (args) => {
  const { values } = parseArgs({ args, options: { review: { type: 'boolean' }, effort: { type: 'string' }, agent: { type: 'string' }, json: { type: 'boolean' } }, strict: true })
  if (values.effort && !['low', 'medium', 'high', 'xhigh', 'max'].includes(values.effort)) throw new Error('Expected low, medium, high, xhigh or max effort')
  const loaded = loadUserConfig()
  if (loaded.error !== undefined) {
    throw new Error(`${loaded.label}: ${loaded.error}`)
  }
  const agent = detectAgent(values.agent)
  const tiers = tierResolver(agent, loaded.config)(values.effort ?? 'medium', values.review)
  const output = values.json ? JSON.stringify({ agent, tiers: tiers ?? null }) : values.review && !tiers
    ? 'agent: ' + agent + '\nno review mapping: select compatible pro, balanced and fast models explicitly. Max is excluded.'
    : formatTiers(agent, tiers)
  process.stdout.write(`${output}\n`)
  return 0
}
