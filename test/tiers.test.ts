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
  it('replaces the built-in default per tier key, not per agent', () => {
    const tiers = resolveTiers('claude', { tiers: { claude: { fast: ['sonnet'] } }, prices: {} })
    expect(tiers).toEqual({ max: ['fable'], pro: ['opus'], balanced: ['sonnet'], fast: ['sonnet'] })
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
