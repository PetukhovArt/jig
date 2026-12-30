import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { detectAgent, loadUserConfig, resolveTiers, runTiers, tierResolver } from '../src/tiers/tiers'

const dirs: string[] = []

const userConfigFile = (text: string): string => {
  const dir = mkdtempSync(join(tmpdir(), 'jig-tiers-'))
  dirs.push(dir)
  const path = join(dir, 'config.jsonc')
  writeFileSync(path, text)
  return path
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

describe('resolveTiers', () => {
  it('migrates old keys and refuses Max disguised as a review tier', () => {
    const { config } = loadUserConfig({ JIG_USER_CONFIG: userConfigFile('{"tiers":{"custom":{"deep":["one"],"standard":["two"]}}}') })
    expect(tierResolver('custom', config)('high', true)).toEqual({ pro: ['one'], balanced: ['two'] })
    config.tiers.custom = { pro: ['gpt-6.3-astra'] }
    expect(() => tierResolver('custom', config)('high', true)).toThrow('Review excludes Max')
  })
  it('keeps native aliases in their own tiers', () => {
    vi.stubEnv('MODEL_CATALOG_CONFIG', userConfigFile('{}'))
    const tiers = resolveTiers('claude', { tiers: { claude: { fast: ['sonnet'] } }, prices: {} })
    expect(tiers).toEqual({ max: ['fable'], pro: ['opus'], balanced: ['sonnet'], fast: ['haiku'] })
  })

  it('recovers the current models when legacy pins are missing or belong to another tier', () => {
    const inventory = ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'].map(id => ({ id }))
    vi.stubEnv('MODEL_CATALOG_CONFIG', userConfigFile(JSON.stringify({ inventories: { codex: inventory } })))
    const { config } = loadUserConfig({ JIG_USER_CONFIG: userConfigFile(JSON.stringify({
      tiers: { codex: { deep: ['gpt-6-luna', 'gpt-5.6-terra'], standard: ['gpt-5.6-terra'], fast: ['gpt-6-luna'] } },
    })) })
    const resolve = tierResolver('codex', config)
    for (const effort of ['low', 'medium', 'high']) {
      expect(resolve(effort, true)).toEqual({ pro: ['gpt-6.2-sol'], balanced: ['gpt-6.1-terra'], fast: ['gpt-6-luna'] })
    }
  })

  it('honors pin order within a custom inventory and falls back at unsupported efforts', () => {
    const inventory = [
      { id: 'vendor/a', tier: 'pro', efforts: ['medium'] },
      { id: 'vendor/b', tier: 'pro', efforts: ['medium'] },
      { id: 'vendor/c', tier: 'pro' },
      { id: 'vendor/d', tier: 'fast' },
    ]
    vi.stubEnv('MODEL_CATALOG_CONFIG', userConfigFile(JSON.stringify({ inventories: { other: inventory } })))
    const resolve = tierResolver('other', { tiers: { other: { pro: ['vendor/d', 'vendor/a', 'vendor/b'] } }, prices: {} })
    expect(resolve('medium', true)?.pro).toEqual(['vendor/a', 'vendor/b'])
    expect(resolve('high', true)?.pro).toEqual(['vendor/c'])
  })

  it('excludes Carbon and orchestrators and recognizes the host families across providers', () => {
    const inventory = ['gemini-4-carbon-high', 'gemini-helium-high', 'claude-sonnet-5-5-high', 'gemini-pro-orchestrator-neon-high'] as const
    vi.stubEnv('MODEL_CATALOG_CONFIG', userConfigFile(JSON.stringify({ inventories: { agy: inventory.map(id => ({ id })) } })))
    const resolve = tierResolver('agy', { tiers: { agy: { max: [inventory[0]] } }, prices: {} })
    expect(resolve('high')).toEqual({ balanced: [inventory[2]], fast: [inventory[1]] })
    expect(resolve('high', true)).toEqual(resolve('high'))
  })

  it('keeps Grok Heavy out of review on any host', () => {
    const inventory = ['grok-4-heavy', 'grok-4', 'grok-4-fast'].map(id => ({ id }))
    vi.stubEnv('MODEL_CATALOG_CONFIG', userConfigFile(JSON.stringify({ inventories: { other: inventory } })))
    expect(tierResolver('other', { tiers: {}, prices: {} })('medium', true)).toEqual({ pro: ['grok-4'], fast: ['grok-4-fast'] })
  })
})

describe('loadUserConfig', () => {
  it.each([
    ['unknown root key', '{ "tier": {} }', '$.tier: unknown key'],
    ['unknown tier', '{ "tiers": { "claude": { "huge": ["opus"] } } }', '$.tiers.claude.huge: unknown key'],
    ['empty models', '{ "tiers": { "codex": { "fast": [] } } }', '$.tiers.codex.fast: expected a non-empty array of strings'],
    ['non-kebab agent', '{ "tiers": { "Claude": {} } }', '$.tiers.Claude: expected a kebab-case agent id'],
  ])('reports %s with its path', (_name, text, error) => {
    expect(loadUserConfig({ JIG_USER_CONFIG: userConfigFile(text) }).error).toBe(error)
  })
})

describe('detectAgent', () => {
  it('prefers the flag over the environment', () => {
    expect(detectAgent('codex', { CLAUDECODE: '1' })).toBe('codex')
    expect(detectAgent('claude-code', { CODEX_THREAD_ID: '1' })).toBe('claude')
    expect(detectAgent(undefined, { JIG_AGENT: 'antigravity' })).toBe('agy')
    expect(detectAgent('other-cli', { CLAUDECODE: '1' })).toBe('other-cli')
  })

  it('prefers claude when Claude Code runs inside a Cursor terminal', () => {
    expect(detectAgent(undefined, { CURSOR_AGENT: '1', CLAUDE_CODE_ENTRYPOINT: 'cli' })).toBe('claude')
  })
})

describe('runTiers', () => {
  it('tells an agent without a mapping to choose by tier', () => {
    vi.stubEnv('JIG_USER_CONFIG', join(tmpdir(), 'jig-tiers-absent', 'config.jsonc'))
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    expect(runTiers(['--agent', 'cursor'])).toBe(0)
    expect(write).toHaveBeenCalledWith(
      'agent: cursor\nno mapping: choose a model that fits the tier (max = explicit only, pro = complex reasoning, balanced = everyday work, fast = mechanical work)\n',
    )
  })
})
